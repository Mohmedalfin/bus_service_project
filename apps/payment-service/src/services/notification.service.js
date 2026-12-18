const crypto = require('node:crypto');
const { AppError, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const paymentRepo = require('../repositories/payment.repository');
const obsRepo = require('../repositories/observation.repository');
const caseRepo = require('../repositories/case.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const {
  normalizeMidtransStatus,
  computeObservationKey,
  buildPaymentFactFromAttempt,
  buildPaymentDelivery
} = require('./fact-normalizer.service');

function createNotificationService({ db, midtransClient }) {
  async function ingestAuthoritativeProviderStatus({ providerOrderId, rawProviderResponse, source }) {
    const normalized = normalizeMidtransStatus(rawProviderResponse);
    const obsKey = computeObservationKey({
      providerOrderId: normalized.providerOrderId || providerOrderId,
      providerTransactionId: normalized.providerTransactionId,
      providerStatus: normalized.providerStatus,
      amount: normalized.amount,
      currency: normalized.currency,
      paidAt: normalized.paidAt
    });

    // Fast path deduplication by observation_key.
    const existingObs = await db.withConnection((conn) => obsRepo.findByKey(conn, obsKey));
    if (existingObs) {
      return { deduplicated: true, observation: existingObs };
    }

    const attemptLookup = await db.withConnection((conn) => paymentRepo.findAttemptByOrderId(conn, providerOrderId));

    // Unmatched order: persist sanitized observation with payment_id = NULL without fabricating fence/booking.
    if (!attemptLookup) {
      return db.withTransaction(async (conn) => {
        const nowUtc = await paymentRepo.getDbUtcNow(conn);
        const dup = await obsRepo.findByKey(conn, obsKey);
        if (dup) {
          return { deduplicated: true, observation: dup };
        }
        const obs = await obsRepo.insertObservation(conn, {
          paymentId: null,
          providerOrderId,
          observationKey: obsKey,
          source,
          verificationResult: 'MISMATCH',
          providerStatus: normalized.providerStatus,
          providerTransactionId: normalized.providerTransactionId,
          observedAmount: normalized.amount,
          observedCurrency: normalized.currency,
          observedPaidAt: normalized.paidAt,
          acceptedFactVersion: null,
          resultCode: 'UNKNOWN_ORDER',
          evidence: {
            provider_status: normalized.providerStatus,
            fraud_status: normalized.fraudStatus
          },
          observedAt: nowUtc
        });
        return { deduplicated: false, observation: obs };
      });
    }

    try {
      return await db.withTransaction(async (conn) => {
        const nowUtc = await paymentRepo.getDbUtcNow(conn);
        const fence = await paymentRepo.findFenceForUpdate(conn, attemptLookup.booking_id);
        const attempt = await paymentRepo.findAttemptByBookingForUpdate(conn, attemptLookup.booking_id);

        const dup = await obsRepo.findByKey(conn, obsKey);
        if (dup) {
          return { deduplicated: true, observation: dup };
        }

        const expectedAmount = parseMoneyBigInt(attempt.amount, 'amount');
        const amountOrOrderMismatch =
          normalized.providerOrderId !== attempt.provider_order_id ||
          normalized.amount !== expectedAmount ||
          normalized.currency !== attempt.currency ||
          (attempt.provider_transaction_id && normalized.providerTransactionId && attempt.provider_transaction_id !== normalized.providerTransactionId);

        if (amountOrOrderMismatch) {
          const obs = await obsRepo.insertObservation(conn, {
            paymentId: attempt.id,
            providerOrderId: attempt.provider_order_id,
            observationKey: obsKey,
            source,
            verificationResult: 'MISMATCH',
            providerStatus: normalized.providerStatus,
            providerTransactionId: normalized.providerTransactionId,
            observedAmount: normalized.amount,
            observedCurrency: normalized.currency,
            observedPaidAt: normalized.paidAt,
            acceptedFactVersion: null,
            resultCode: 'AMOUNT_OR_ORDER_MISMATCH',
            evidence: {
              expected_amount: expectedAmount,
              observed_amount: normalized.amount,
              provider_status: normalized.providerStatus
            },
            observedAt: nowUtc
          });
          const caseKey = crypto.createHash('sha256').update(`mismatch:${attempt.id}:${obs.id}`).digest();
          await caseRepo.insertCase(conn, {
            bookingId: attempt.booking_id,
            paymentId: attempt.id,
            observationId: obs.id,
            caseKey,
            reason: 'AMOUNT_MISMATCH',
            status: 'NEEDS_REVIEW',
            amount: normalized.amount,
            evidence: { observation_id: obs.id, expected_amount: expectedAmount },
            detectedAt: nowUtc
          });
          return { deduplicated: false, observation: obs };
        }

        // Post-success refund/chargeback anomaly: preserve financial SUCCESS, open anomaly case.
        if (attempt.status === 'SUCCESS' && normalized.isPostSuccessAnomaly) {
          const obs = await obsRepo.insertObservation(conn, {
            paymentId: attempt.id,
            providerOrderId: attempt.provider_order_id,
            observationKey: obsKey,
            source,
            verificationResult: 'VERIFIED',
            providerStatus: normalized.providerStatus,
            providerTransactionId: normalized.providerTransactionId,
            observedAmount: normalized.amount,
            observedCurrency: normalized.currency,
            observedPaidAt: normalized.paidAt,
            acceptedFactVersion: null,
            resultCode: 'POST_CONFIRMATION_ANOMALY',
            evidence: { provider_status: normalized.providerStatus },
            observedAt: nowUtc
          });
          const caseKey = crypto.createHash('sha256').update(`post-success:${attempt.id}:${normalized.providerStatus}`).digest();
          const existingCase = await caseRepo.findByKey(conn, caseKey);
          if (!existingCase) {
            await caseRepo.insertCase(conn, {
              bookingId: attempt.booking_id,
              paymentId: attempt.id,
              observationId: obs.id,
              caseKey,
              reason: 'POST_CONFIRMATION_ANOMALY',
              status: 'NEEDS_REVIEW',
              amount: expectedAmount,
              evidence: { observation_id: obs.id, provider_status: normalized.providerStatus },
              detectedAt: nowUtc
            });
          }
          return { deduplicated: false, observation: obs };
        }

        // Never regress SUCCESS on stale pending/non-success notification.
        if (attempt.status === 'SUCCESS' && normalized.internalStatus !== 'SUCCESS') {
          const obs = await obsRepo.insertObservation(conn, {
            paymentId: attempt.id,
            providerOrderId: attempt.provider_order_id,
            observationKey: obsKey,
            source,
            verificationResult: 'VERIFIED',
            providerStatus: normalized.providerStatus,
            providerTransactionId: normalized.providerTransactionId,
            observedAmount: normalized.amount,
            observedCurrency: normalized.currency,
            observedPaidAt: normalized.paidAt,
            acceptedFactVersion: null,
            resultCode: 'IGNORED_NO_REGRESSION',
            evidence: { provider_status: normalized.providerStatus },
            observedAt: nowUtc
          });
          return { deduplicated: false, observation: obs };
        }

        // Accept new monotonic fact_version.
        const nextVersion = Number(attempt.fact_version) + 1;
        const obsId = crypto.randomUUID();
        const obs = await obsRepo.insertObservation(conn, {
          id: obsId,
          paymentId: attempt.id,
          providerOrderId: attempt.provider_order_id,
          observationKey: obsKey,
          source,
          verificationResult: normalized.internalStatus === 'UNKNOWN' ? 'AMBIGUOUS' : 'VERIFIED',
          providerStatus: normalized.providerStatus,
          providerTransactionId: normalized.providerTransactionId,
          observedAmount: normalized.amount,
          observedCurrency: normalized.currency,
          observedPaidAt: normalized.paidAt,
          acceptedFactVersion: nextVersion,
          resultCode: `FACT_${normalized.internalStatus}`,
          evidence: {
            provider_status: normalized.providerStatus,
            fraud_status: normalized.fraudStatus
          },
          observedAt: nowUtc
        });

        const updatedAttempt = await paymentRepo.applyVerifiedFactToAttempt(conn, {
          paymentId: attempt.id,
          nextStatus: normalized.internalStatus,
          providerTransactionId: normalized.providerTransactionId,
          providerStatus: normalized.providerStatus,
          paidAt: normalized.paidAt,
          verifiedAt: nowUtc,
          nextFactVersion: nextVersion,
          nowUtc
        });

        // If fence was CLOSED and a verified SUCCESS arrives, update close outcome to PAYMENT_SUCCESS.
        if (fence && fence.status === 'CLOSED' && normalized.internalStatus === 'SUCCESS') {
          await paymentRepo.updateCloseOutcome(conn, {
            bookingId: attempt.booking_id,
            closeOutcome: 'PAYMENT_SUCCESS',
            outcomeEvidence: { observation_id: obsId, fact_version: nextVersion },
            nowUtc
          });
        }

        const fact = buildPaymentFactFromAttempt({
          attempt: updatedAttempt,
          observationId: obsId,
          factVersion: nextVersion,
          status: normalized.internalStatus,
          paidAt: normalized.paidAt,
          verifiedAt: nowUtc,
          providerStatus: normalized.providerStatus
        });
        const delivery = buildPaymentDelivery({ observationId: obsId, fact });

        await jobRepo.insertJobIfAbsent(conn, {
          jobType: 'DELIVER_PAYMENT_FACT',
          resourceId: attempt.booking_id,
          operationId: obsId,
          dedupeKey: jobRepo.computeDedupeKey(['DELIVER_PAYMENT_FACT', attempt.id, nextVersion]),
          payload: { delivery },
          nowUtc
        });

        return { deduplicated: false, observation: obs, attempt: updatedAttempt };
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const raced = await db.withConnection((conn) => obsRepo.findByKey(conn, obsKey));
        if (raced) {
          return { deduplicated: true, observation: raced };
        }
      }
      throw err;
    }
  }

  async function handleMidtransWebhook({ payload }) {
    const validSig = midtransClient.verifyNotification(payload);
    if (!validSig) {
      throw new AppError({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Signature notifikasi Midtrans tidak valid.',
        statusCode: 401,
        retryable: false
      });
    }

    // Always query authoritative status from Midtrans API; never trust webhook status alone.
    const statusRes = await midtransClient.queryStatus(payload.order_id);
    if (!statusRes.found || !statusRes.raw) {
      throw new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Status transaksi tidak dapat diverifikasi di Midtrans.',
        statusCode: 503,
        retryable: true
      });
    }

    await ingestAuthoritativeProviderStatus({
      providerOrderId: payload.order_id,
      rawProviderResponse: statusRes.raw,
      source: 'WEBHOOK'
    });

    return { received: true };
  }

  return Object.freeze({
    ingestAuthoritativeProviderStatus,
    handleMidtransWebhook
  });
}

module.exports = { createNotificationService };
