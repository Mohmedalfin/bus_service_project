const crypto = require('node:crypto');
const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');
const { generateQrBytes, generateTicketNumber } = require('../security/qr-codec');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');
const ticketRepo = require('../repositories/ticket.repository');

const MAX_RANDOM_COLLISION_RETRIES = 3;

function getItemId(item) {
  return (item && (item.booking_item_id || item.id)) || '';
}

function computeIssuanceFingerprint(evidence) {
  const sortedItems = [...evidence.items]
    .sort((a, b) => getItemId(a).localeCompare(getItemId(b)))
    .map((item) => ({
      booking_item_id: getItemId(item),
      schedule_seat_id: item.schedule_seat_id,
      seat_label: item.seat_label,
      passenger_name: item.passenger_name
    }));

  const canonical = JSON.stringify({
    booking_id: evidence.booking_id,
    customer_id: evidence.customer_id,
    schedule_id: evidence.schedule_id,
    finalized_at: evidence.finalized_at,
    trip_snapshot: {
      origin_city: evidence.trip_snapshot.origin_city,
      destination_city: evidence.trip_snapshot.destination_city,
      boarding_point: evidence.trip_snapshot.boarding_point,
      dropping_point: evidence.trip_snapshot.dropping_point,
      departure_at: evidence.trip_snapshot.departure_at,
      arrival_at: evidence.trip_snapshot.arrival_at
    },
    items: sortedItems
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest();
}

function validateIssuanceEvidence(evidence, expectedBookingId) {
  if (!evidence || typeof evidence !== 'object') {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'Bukti kelayakan penerbitan tiket tidak valid.',
      statusCode: 502,
      retryable: false
    });
  }
  if (evidence.booking_id !== expectedBookingId) {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'booking_id pada bukti penerbitan tidak cocok.',
      statusCode: 502,
      retryable: false
    });
  }
  if (evidence.status !== 'CONFIRMED') {
    throw new AppError({
      code: 'INVALID_STATE',
      message: 'Booking belum berstatus CONFIRMED.',
      statusCode: 409,
      retryable: false
    });
  }
  if (!UUID_V4_REGEX.test(evidence.customer_id || '') || !UUID_V4_REGEX.test(evidence.schedule_id || '')) {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'Identitas customer atau jadwal pada bukti penerbitan tidak valid.',
      statusCode: 502,
      retryable: false
    });
  }
  const trip = evidence.trip_snapshot;
  if (!trip || typeof trip !== 'object') {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'trip_snapshot pada bukti penerbitan tidak tersedia.',
      statusCode: 502,
      retryable: false
    });
  }
  const finalizedAt = parseIsoTimestampToMysqlUtc(evidence.finalized_at, 'finalized_at');
  const departureAt = parseIsoTimestampToMysqlUtc(trip.departure_at, 'departure_at');
  const arrivalAt = parseIsoTimestampToMysqlUtc(trip.arrival_at, 'arrival_at');
  if (mysqlUtcToEpochMicros(finalizedAt) >= mysqlUtcToEpochMicros(departureAt)) {
    throw new AppError({
      code: 'INVALID_STATE',
      message: 'Booking difinalisasi melewati waktu keberangkatan.',
      statusCode: 409,
      retryable: false
    });
  }
  if (!Array.isArray(evidence.items) || evidence.items.length === 0) {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'Daftar penumpang/kursi pada bukti penerbitan kosong.',
      statusCode: 502,
      retryable: false
    });
  }
  const seenItems = new Set();
  const seenSeats = new Set();
  for (const item of evidence.items) {
    const itemId = getItemId(item);
    if (
      !item
      || !UUID_V4_REGEX.test(itemId)
      || !UUID_V4_REGEX.test(item.schedule_seat_id || '')
      || typeof item.seat_label !== 'string'
      || typeof item.passenger_name !== 'string'
      || item.seat_label.trim() === ''
      || item.passenger_name.trim() === ''
    ) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Item kursi/penumpang pada bukti penerbitan tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }
    if (seenItems.has(itemId) || seenSeats.has(item.schedule_seat_id)) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Duplikasi item kursi pada bukti penerbitan.',
        statusCode: 502,
        retryable: false
      });
    }
    seenItems.add(itemId);
    seenSeats.add(item.schedule_seat_id);
  }
  return { finalizedAt, departureAt, arrivalAt };
}

function isRandomTokenCollision(err) {
  if (!err || err.code !== 'ER_DUP_ENTRY') {
    return false;
  }
  const msg = String(err.sqlMessage || err.message || '');
  return msg.includes('uq_tickets_ticket_number') || msg.includes('uq_tickets_qr_identifier');
}

function createIssuanceService({ db, internalClients }) {
  async function resolveExistingIssuance(conn, { operationId, bookingId }) {
    const byOp = await ticketRepo.findIssuanceById(conn, operationId);
    if (byOp) {
      if (byOp.booking_id !== bookingId) {
        throw new AppError({
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'operation_id sudah digunakan untuk booking lain.',
          statusCode: 409,
          retryable: false
        });
      }
      const tickets = await ticketRepo.listTicketsByBookingId(conn, bookingId);
      return { statusCode: 200, receipt: ticketRepo.toIssueReceiptDto(byOp, tickets) };
    }

    const byBooking = await ticketRepo.findIssuanceByBookingId(conn, bookingId);
    if (byBooking) {
      throw new AppError({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Tiket untuk booking ini sudah diterbitkan oleh operation_id lain.',
        statusCode: 409,
        retryable: false
      });
    }
    return null;
  }

  async function issueTickets({ command, context }) {
    const existing = await db.withConnection((conn) => resolveExistingIssuance(conn, command));
    if (existing) {
      return existing;
    }

    const evidence = await internalClients.getIssuanceEligibility({
      bookingId: command.bookingId,
      context
    });
    const { departureAt, arrivalAt } = validateIssuanceEvidence(evidence, command.bookingId);
    const fingerprint = computeIssuanceFingerprint(evidence);
    const confirmationEvidence = {
      source: 'booking-service:INT-17',
      booking_id: evidence.booking_id,
      status: evidence.status,
      finalized_at: evidence.finalized_at,
      item_count: evidence.items.length
    };

    for (let attempt = 0; attempt <= MAX_RANDOM_COLLISION_RETRIES; attempt += 1) {
      try {
        return await db.withTransaction(async (conn) => {
          const raceExisting = await resolveExistingIssuance(conn, command);
          if (raceExisting) {
            return raceExisting;
          }

          const issuedAt = await ticketRepo.getDbUtcNow(conn);
          const opRow = await ticketRepo.insertIssuanceOperation(conn, {
            id: command.operationId,
            bookingId: command.bookingId,
            fingerprint,
            expectedCount: evidence.items.length,
            confirmationEvidence,
            issuedAt
          });

          const sortedItems = [...evidence.items].sort((a, b) => getItemId(a).localeCompare(getItemId(b)));
          for (const item of sortedItems) {
            await ticketRepo.insertTicket(conn, {
              id: crypto.randomUUID(),
              issuanceOperationId: command.operationId,
              bookingId: command.bookingId,
              bookingItemId: getItemId(item),
              customerId: evidence.customer_id,
              scheduleId: evidence.schedule_id,
              scheduleSeatId: item.schedule_seat_id,
              ticketNumber: generateTicketNumber(),
              qrIdentifier: generateQrBytes(),
              passengerName: item.passenger_name,
              seatLabel: item.seat_label,
              originCity: evidence.trip_snapshot.origin_city,
              destinationCity: evidence.trip_snapshot.destination_city,
              boardingPoint: evidence.trip_snapshot.boarding_point,
              droppingPoint: evidence.trip_snapshot.dropping_point,
              departureAt,
              arrivalAt,
              issuedAt
            });
          }

          const tickets = await ticketRepo.listTicketsByBookingId(conn, command.bookingId);
          if (tickets.length !== evidence.items.length) {
            throw new AppError({
              code: 'INTERNAL_ERROR',
              message: 'Jumlah tiket yang diterbitkan tidak konsisten.',
              statusCode: 500,
              retryable: true
            });
          }
          return { statusCode: 201, receipt: ticketRepo.toIssueReceiptDto(opRow, tickets) };
        });
      } catch (err) {
        if (isRandomTokenCollision(err) && attempt < MAX_RANDOM_COLLISION_RETRIES) {
          continue;
        }
        if (err && err.code === 'ER_DUP_ENTRY') {
          const raced = await db.withConnection((conn) => resolveExistingIssuance(conn, command));
          if (raced) {
            return raced;
          }
        }
        throw err;
      }
    }

    throw new AppError({
      code: 'INTERNAL_ERROR',
      message: 'Gagal menghasilkan identifier tiket yang unik.',
      statusCode: 500,
      retryable: true
    });
  }

  async function getIssuanceReceipt({ operationId, bookingId }) {
    const opRow = await db.withConnection((conn) => ticketRepo.findIssuanceById(conn, operationId));
    if (!opRow || opRow.booking_id !== bookingId) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Tanda terima penerbitan tiket tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }
    const tickets = await db.withConnection((conn) => ticketRepo.listTicketsByBookingId(conn, bookingId));
    return ticketRepo.toIssueReceiptDto(opRow, tickets);
  }

  return Object.freeze({
    issueTickets,
    getIssuanceReceipt
  });
}

module.exports = { createIssuanceService };
