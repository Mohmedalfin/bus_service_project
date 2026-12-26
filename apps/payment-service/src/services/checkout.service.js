const crypto = require('node:crypto');
const { AppError, formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const paymentRepo = require('../repositories/payment.repository');
const obsRepo = require('../repositories/observation.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { encryptCheckoutField, decryptCheckoutField } = require('../security/checkout-crypto');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');

function createCheckoutService({
  db,
  internalClients,
  midtransClient,
  checkoutKeyRing,
  recoveryLeaseSeconds = 60,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  function decryptCheckoutForDisclosure(attempt) {
    if (!attempt.checkout_url_ciphertext || !checkoutKeyRing) {
      return null;
    }
    try {
      const redirectUrl = decryptCheckoutField({
        envelope: attempt.checkout_url_ciphertext,
        paymentId: attempt.id,
        bookingId: attempt.booking_id,
        providerOrderId: attempt.provider_order_id,
        fieldName: 'checkout_url',
        keyRing: checkoutKeyRing
      });
      return {
        redirect_url: redirectUrl,
        snap_token: attempt.checkout_token_ciphertext ? decryptCheckoutField({
          envelope: attempt.checkout_token_ciphertext,
          paymentId: attempt.id,
          bookingId: attempt.booking_id,
          providerOrderId: attempt.provider_order_id,
          fieldName: 'checkout_token',
          keyRing: checkoutKeyRing
        }) : null,
        expires_at: formatUtcTimestamp(attempt.provider_expires_at || attempt.booking_expires_at)
      };
    } catch (_err) {
      return null;
    }
  }

  async function executeCreateCheckoutJob({ job, context = null }) {
    const bookingId = job.resource_id;

    // Step 1: Under root -> attempt -> job lock, claim NOT_DISPATCHED -> MAY_HAVE_SENT before HTTP.
    const prep = await db.withTransaction(async (conn) => {
      const fence = await paymentRepo.findFenceForUpdate(conn, bookingId);
      const attempt = await paymentRepo.findAttemptByBookingForUpdate(conn, bookingId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await paymentRepo.getDbUtcNow(conn);

      if (!lockedJob || lockedJob.status !== 'RUNNING' || lockedJob.lease_token !== job.lease_token) {
        return { skip: true };
      }
      if (!fence || !attempt || fence.status !== 'OPEN') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'FENCE_CLOSED_BEFORE_DISPATCH' },
          nowUtc
        });
        return { skip: true, attempt };
      }
      if (attempt.dispatch_state !== 'NOT_DISPATCHED') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_CLAIMED', dispatch_state: attempt.dispatch_state },
          nowUtc
        });
        return { skip: true, attempt };
      }

      const remainingMicros = mysqlUtcToEpochMicros(attempt.booking_expires_at) - mysqlUtcToEpochMicros(nowUtc);
      const remainingMinutes = Math.floor(Number(remainingMicros / 1_000_000n) / 60);
      if (remainingMinutes < 5) {
        await paymentRepo.markAttemptLocalCancelled(conn, { paymentId: attempt.id, nowUtc });
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'DEADLINE_TOO_CLOSE' },
          nowUtc
        });
        return { skip: true, attempt: await paymentRepo.findAttemptById(conn, attempt.id) };
      }

      const claimed = await paymentRepo.claimDispatchMayHaveSent(conn, { paymentId: attempt.id, nowUtc });
      if (!claimed) {
        return { skip: true, attempt };
      }

      return {
        skip: false,
        attempt,
        startTimeMysqlUtc: nowUtc,
        durationMinutes: remainingMinutes,
        providerExpiresAt: attempt.booking_expires_at
      };
    });

    if (prep.skip) {
      return { outcome: 'SKIPPED', attempt: prep.attempt || null };
    }

    // Step 2: Execute single Midtrans Snap create call OUTSIDE SQL transaction.
    let created = null;
    let createErr = null;
    try {
      created = await midtransClient.createCheckout({
        orderId: prep.attempt.provider_order_id,
        grossAmount: parseMoneyBigInt(prep.attempt.amount, 'amount'),
        startTimeMysqlUtc: prep.startTimeMysqlUtc,
        durationMinutes: prep.durationMinutes
      });
    } catch (err) {
      createErr = err;
    }

    // Step 3: Persist encrypted checkout evidence or mark UNKNOWN + reconcile.
    return db.withTransaction(async (conn) => {
      const attempt = await paymentRepo.findAttemptByBookingForUpdate(conn, bookingId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await paymentRepo.getDbUtcNow(conn);

      if (
        !lockedJob ||
        lockedJob.status !== 'RUNNING' ||
        lockedJob.lease_token !== job.lease_token ||
        mysqlUtcToEpochMicros(lockedJob.lease_until) <= mysqlUtcToEpochMicros(nowUtc)
      ) {
        return { outcome: 'STALE_LEASE', attempt };
      }

      if (createErr || !created) {
        const errCode = createErr instanceof AppError ? createErr.code : 'UPSTREAM_UNAVAILABLE';
        const updated = await paymentRepo.markAttemptUnknown(conn, { paymentId: attempt.id, nowUtc });
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'UNKNOWN', attempt: updated, errorCode: errCode };
      }

      const tokenCiphertext = encryptCheckoutField({
        plaintext: created.token,
        paymentId: attempt.id,
        bookingId: attempt.booking_id,
        providerOrderId: attempt.provider_order_id,
        fieldName: 'checkout_token',
        keyRing: checkoutKeyRing
      });
      const urlCiphertext = encryptCheckoutField({
        plaintext: created.redirectUrl,
        paymentId: attempt.id,
        bookingId: attempt.booking_id,
        providerOrderId: attempt.provider_order_id,
        fieldName: 'checkout_url',
        keyRing: checkoutKeyRing
      });

      const updated = await paymentRepo.storeCheckoutResponse(conn, {
        paymentId: attempt.id,
        providerExpiresAt: prep.providerExpiresAt,
        tokenCiphertext,
        urlCiphertext,
        nowUtc
      });

      await obsRepo.insertObservation(conn, {
        paymentId: attempt.id,
        providerOrderId: attempt.provider_order_id,
        observationKey: crypto.createHash('sha256').update(`create:${attempt.id}`).digest(),
        source: 'CREATE_RESPONSE',
        verificationResult: 'VERIFIED',
        providerStatus: 'pending',
        observedAmount: parseMoneyBigInt(attempt.amount, 'amount'),
        observedCurrency: 'IDR',
        resultCode: 'CHECKOUT_CREATED',
        evidence: { provider_order_id: attempt.provider_order_id },
        observedAt: nowUtc
      });

      await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { outcome: 'CHECKOUT_CREATED' },
        nowUtc
      });

      return { outcome: 'CREATED', attempt: updated, context };
    });
  }

  async function initiatePayment({ bookingId, actor, context }) {
    const eligibility = await internalClients.getBookingEligibility({
      bookingId,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (eligibility.customer_id !== actor.id || eligibility.booking_id !== bookingId) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
    }

    // Configuration failures are known before dispatch; do not persist an ambiguous attempt.
    midtransClient.assertCheckoutConfigured?.();

    const bookingExpiresAt = eligibility.expires_at ? parseIsoTimestampToMysqlUtc(eligibility.expires_at, 'expires_at') : null;

    // Ensure OPEN fence & check existing attempt atomically.
    const initState = await db.withTransaction(async (conn) => {
      const nowUtc = await paymentRepo.getDbUtcNow(conn);
      const fence = await paymentRepo.ensureOpenFenceForUpdate(conn, { bookingId, nowUtc });
      const existing = await paymentRepo.findAttemptByBookingForUpdate(conn, bookingId);

      if (existing) {
        return { created: false, fence, attempt: existing, job: null, nowUtc };
      }

      if (fence.status !== 'OPEN') {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Pembayaran untuk pemesanan ini sudah ditutup.',
          statusCode: 409,
          retryable: false
        });
      }
      if (!eligibility.eligible || eligibility.status !== 'PENDING_PAYMENT' || !bookingExpiresAt) {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Pemesanan tidak memenuhi syarat untuk inisiasi pembayaran.',
          statusCode: 409,
          retryable: false
        });
      }
      if (mysqlUtcToEpochMicros(bookingExpiresAt) <= mysqlUtcToEpochMicros(nowUtc)) {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Batas waktu pemesanan telah berakhir.',
          statusCode: 409,
          retryable: false
        });
      }

      const paymentId = crypto.randomUUID();
      const dispatchOpId = crypto.randomUUID();
      const providerOrderId = `BKG-${bookingId}`;
      const attempt = await paymentRepo.insertAttempt(conn, {
        id: paymentId,
        bookingId,
        customerId: actor.id,
        reservationId: eligibility.reservation_id,
        providerOrderId,
        amount: parseMoneyBigInt(eligibility.total_amount, 'total_amount'),
        bookingExpiresAt,
        dispatchOperationId: dispatchOpId,
        nowUtc
      });

      const job = await jobRepo.insertJobIfAbsent(conn, {
        jobType: 'CREATE_CHECKOUT',
        resourceId: bookingId,
        operationId: dispatchOpId,
        dedupeKey: jobRepo.computeDedupeKey(['CREATE_CHECKOUT', bookingId, dispatchOpId]),
        payload: { booking_id: bookingId, payment_id: paymentId },
        nowUtc
      });

      return { created: true, fence, attempt, job, nowUtc };
    });

    let currentAttempt = initState.attempt;
    let currentFence = initState.fence;
    let statusCode = 200;

    if (initState.created && initState.job) {
      const claimedJob = await db.withTransaction(async (conn) => {
        const nowUtc = await paymentRepo.getDbUtcNow(conn);
        return jobRepo.claimSpecificJob(conn, {
          jobId: initState.job.id,
          workerId: `http:${context ? context.requestId : crypto.randomUUID()}`,
          leaseSeconds: recoveryLeaseSeconds,
          nowUtc
        });
      });

      if (claimedJob) {
        const res = await executeCreateCheckoutJob({ job: claimedJob, context });
        if (res.attempt) {
          currentAttempt = res.attempt;
        }
      }
      currentFence = await db.withConnection((conn) => paymentRepo.findFenceByBooking(conn, bookingId));
      statusCode = currentAttempt.status === 'PENDING' ? 201 : 202;
    } else if (currentAttempt.status === 'INITIATING' || currentAttempt.status === 'UNKNOWN') {
      statusCode = 202;
    }

    const canDiscloseCheckout =
      currentFence &&
      currentFence.status === 'OPEN' &&
      currentAttempt.status === 'PENDING' &&
      eligibility.eligible;

    return {
      statusCode,
      location: `/api/v1/bookings/${bookingId}/payment`,
      data: {
        ...paymentRepo.toPaymentSummaryDto(currentAttempt),
        checkout: canDiscloseCheckout ? decryptCheckoutForDisclosure(currentAttempt) : null,
        booking_status: eligibility.status
      }
    };
  }

  async function getCustomerPayment({ bookingId, actor, context }) {
    const attempt = await db.withConnection((conn) => paymentRepo.findAttemptByBooking(conn, bookingId));
    const fence = await db.withConnection((conn) => paymentRepo.findFenceByBooking(conn, bookingId));

    if (attempt && attempt.customer_id !== actor.id) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
    }

    let eligibility = null;
    let bookingUnavailable = false;
    try {
      eligibility = await internalClients.getBookingEligibility({
        bookingId,
        accessToken: actor.accessToken,
        actorClaims: actor.claims,
        context
      });
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 404) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      bookingUnavailable = true;
    }

    if (!attempt) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
    }

    const nowUtc = await db.withConnection((conn) => paymentRepo.getDbUtcNow(conn));
    const canDiscloseCheckout =
      !bookingUnavailable &&
      eligibility &&
      eligibility.eligible &&
      fence &&
      fence.status === 'OPEN' &&
      attempt.status === 'PENDING' &&
      mysqlUtcToEpochMicros(nowUtc) < mysqlUtcToEpochMicros(attempt.booking_expires_at);

    return {
      data: {
        ...paymentRepo.toPaymentSummaryDto(attempt),
        checkout: canDiscloseCheckout ? decryptCheckoutForDisclosure(attempt) : null,
        booking_status: eligibility ? eligibility.status : null
      },
      extraMeta: bookingUnavailable ? { booking_source: 'UNAVAILABLE' } : {}
    };
  }

  return Object.freeze({
    executeCreateCheckoutJob,
    initiatePayment,
    getCustomerPayment
  });
}

module.exports = { createCheckoutService };
