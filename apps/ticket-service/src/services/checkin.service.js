const crypto = require('node:crypto');
const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');
const { decodeCanonicalQr } = require('../security/qr-codec');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');
const ticketRepo = require('../repositories/ticket.repository');

const MICROS_PER_MINUTE = 60n * 1_000_000n;

function isWithinCheckinWindow(nowUtcMysql, departureAtMysql, windowMinutes) {
  const nowMicros = mysqlUtcToEpochMicros(nowUtcMysql);
  const depMicros = mysqlUtcToEpochMicros(departureAtMysql);
  const openMicros = depMicros - BigInt(windowMinutes) * MICROS_PER_MINUTE;
  return nowMicros >= openMicros && nowMicros < depMicros;
}

function computeCheckinFingerprint({ operationId, operatorId, ticketId, scheduleId }) {
  const canonical = JSON.stringify({
    operation_id: operationId,
    operator_id: operatorId,
    ticket_id: ticketId,
    schedule_id: scheduleId
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest();
}

function createCheckinService({ db, internalClients, checkinWindowMinutes = 60 }) {
  async function requireAssignedCheckinContext({ scheduleId, actor, context }) {
    const ctx = await internalClients.getCheckinContext({
      scheduleId,
      operatorId: actor.id,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (!ctx || ctx.assigned !== true) {
      throw new AppError({
        code: 'FORBIDDEN',
        message: 'Operator tidak ditugaskan pada jadwal ini.',
        statusCode: 403,
        retryable: false
      });
    }
    return ctx;
  }

  async function resolveTicketForValidation({ input, actor, context }) {
    const ctx = await requireAssignedCheckinContext({
      scheduleId: input.scheduleId,
      actor,
      context
    });

    const nowUtc = await db.withConnection((conn) => ticketRepo.getDbUtcNow(conn));
    const checkedAt = formatUtcTimestamp(nowUtc);
    const qrBuffer = decodeCanonicalQr(input.qrCode);
    if (!qrBuffer) {
      return { valid: false, reason_code: 'TICKET_INVALID', ticket: null, checked_at: checkedAt };
    }

    const ticket = await db.withConnection((conn) => ticketRepo.findTicketByQr(conn, qrBuffer));
    if (!ticket || ticket.schedule_id !== input.scheduleId) {
      return { valid: false, reason_code: 'TICKET_INVALID', ticket: null, checked_at: checkedAt };
    }
    if (ticket.status !== 'ISSUED') {
      return {
        valid: false,
        reason_code: 'TICKET_ALREADY_USED',
        ticket: ticketRepo.toManifestItemDto(ticket),
        checked_at: checkedAt
      };
    }

    const departureMysql = parseIsoTimestampToMysqlUtc(ctx.departure_at, 'departure_at');
    if (ctx.schedule_status !== 'PUBLISHED' || !isWithinCheckinWindow(nowUtc, departureMysql, checkinWindowMinutes)) {
      return {
        valid: false,
        reason_code: 'CHECKIN_CLOSED',
        ticket: ticketRepo.toManifestItemDto(ticket),
        checked_at: checkedAt
      };
    }

    return {
      valid: true,
      reason_code: null,
      ticket: ticketRepo.toManifestItemDto(ticket),
      checked_at: checkedAt
    };
  }

  async function verifyReplayOrConflict(conn, { existingCheckin, command, actor, ticket }) {
    const expectedFp = computeCheckinFingerprint({
      operationId: command.operationId,
      operatorId: actor.id,
      ticketId: ticket ? ticket.id : existingCheckin.ticket_id,
      scheduleId: command.scheduleId
    });
    if (
      !ticket
      || existingCheckin.ticket_id !== ticket.id
      || existingCheckin.schedule_id !== command.scheduleId
      || existingCheckin.operator_id !== actor.id
      || !Buffer.isBuffer(existingCheckin.fingerprint)
      || !crypto.timingSafeEqual(existingCheckin.fingerprint, expectedFp)
    ) {
      throw new AppError({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'operation_id sudah digunakan untuk permintaan check-in berbeda.',
        statusCode: 409,
        retryable: false
      });
    }
    return ticketRepo.toCheckinReceiptDto(existingCheckin, ticket.ticket_number);
  }

  async function checkinTicket({ command, actor, context }) {
    const ctx = await requireAssignedCheckinContext({
      scheduleId: command.scheduleId,
      actor,
      context
    });
    const departureMysql = parseIsoTimestampToMysqlUtc(ctx.departure_at, 'departure_at');

    try {
      return await db.withTransaction(async (conn) => {
        const ticket = await ticketRepo.findTicketByQrForUpdate(conn, command.qrBuffer);
        const existingCheckin = await ticketRepo.findCheckinById(conn, command.operationId);

        if (existingCheckin) {
          return verifyReplayOrConflict(conn, { existingCheckin, command, actor, ticket });
        }

        if (!ticket || ticket.schedule_id !== command.scheduleId) {
          throw new AppError({
            code: 'NOT_FOUND',
            message: 'Tiket tidak ditemukan pada jadwal ini.',
            statusCode: 404,
            retryable: false
          });
        }

        if (ticket.status !== 'ISSUED') {
          throw new AppError({
            code: 'TICKET_ALREADY_USED',
            message: 'Tiket sudah digunakan untuk check-in.',
            statusCode: 409,
            retryable: false
          });
        }

        const nowUtc = await ticketRepo.getDbUtcNow(conn);
        if (ctx.schedule_status !== 'PUBLISHED' || !isWithinCheckinWindow(nowUtc, departureMysql, checkinWindowMinutes)) {
          throw new AppError({
            code: 'CHECKIN_CLOSED',
            message: 'Check-in hanya dibuka dalam jendela waktu sebelum keberangkatan.',
            statusCode: 409,
            retryable: false
          });
        }

        const marked = await ticketRepo.markTicketUsedConditional(conn, {
          ticketId: ticket.id,
          scheduleId: command.scheduleId,
          nowUtc
        });
        if (!marked) {
          throw new AppError({
            code: 'TICKET_ALREADY_USED',
            message: 'Tiket sudah digunakan untuk check-in.',
            statusCode: 409,
            retryable: false
          });
        }

        const fingerprint = computeCheckinFingerprint({
          operationId: command.operationId,
          operatorId: actor.id,
          ticketId: ticket.id,
          scheduleId: command.scheduleId
        });
        const authorizationEvidence = {
          source: 'transport-service:INT-13',
          schedule_id: command.scheduleId,
          operator_id: actor.id,
          assigned: true,
          schedule_status: ctx.schedule_status,
          departure_at: ctx.departure_at,
          checked_at: ctx.checked_at || formatUtcTimestamp(nowUtc)
        };

        const checkinRow = await ticketRepo.insertCheckin(conn, {
          id: command.operationId,
          ticketId: ticket.id,
          scheduleId: command.scheduleId,
          operatorId: actor.id,
          fingerprint,
          checkedInAt: nowUtc,
          requestId: (context && context.requestId) || 'system',
          authorizationEvidence
        });

        return ticketRepo.toCheckinReceiptDto(checkinRow, ticket.ticket_number);
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const existingCheckin = await db.withConnection((conn) => ticketRepo.findCheckinById(conn, command.operationId));
        if (existingCheckin) {
          const ticket = await db.withConnection((conn) => ticketRepo.findTicketByQr(conn, command.qrBuffer));
          return db.withConnection((conn) => verifyReplayOrConflict(conn, { existingCheckin, command, actor, ticket }));
        }
        throw new AppError({
          code: 'TICKET_ALREADY_USED',
          message: 'Tiket sudah digunakan untuk check-in.',
          statusCode: 409,
          retryable: false
        });
      }
      throw err;
    }
  }

  return Object.freeze({
    resolveTicketForValidation,
    checkinTicket
  });
}

module.exports = {
  isWithinCheckinWindow,
  createCheckinService
};
