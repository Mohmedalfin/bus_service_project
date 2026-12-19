const { AppError, formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const { mysqlUtcToEpochMicros } = require('../utils/time');

function createProjectionService({ db }) {
  async function getPaymentEligibility({ bookingId, actor }) {
    return db.withConnection(async (conn) => {
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      const booking = await bookingRepo.findById(conn, bookingId);
      if (!booking || booking.customer_id !== actor.id) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
      }
      const holdOp = await opRepo.findByBookingAndType(conn, { bookingId: booking.id, operationType: 'HOLD' });
      const hasCompleteHold = Boolean(
        booking.status === 'PENDING_PAYMENT' &&
        booking.trip_snapshot &&
        booking.unit_price !== null &&
        booking.total_amount !== null &&
        booking.expires_at &&
        booking.departure_at &&
        holdOp
      );
      const beforeExpiry = Boolean(
        booking.expires_at && mysqlUtcToEpochMicros(nowUtc) < mysqlUtcToEpochMicros(booking.expires_at)
      );
      const eligible = hasCompleteHold && beforeExpiry;

      return {
        schema_version: 1,
        booking_id: booking.id,
        customer_id: booking.customer_id,
        status: booking.status,
        reservation_id: booking.reservation_id,
        schedule_id: booking.schedule_id,
        unit_price: booking.unit_price === null ? null : parseMoneyBigInt(booking.unit_price, 'unit_price'),
        total_amount: booking.total_amount === null ? null : parseMoneyBigInt(booking.total_amount, 'total_amount'),
        currency: booking.currency,
        expires_at: booking.expires_at ? formatUtcTimestamp(booking.expires_at) : null,
        departure_at: booking.departure_at ? formatUtcTimestamp(booking.departure_at) : null,
        seat_count: Number(booking.seat_count),
        hold_operation_id: holdOp ? holdOp.id : null,
        state_version: Number(booking.state_version),
        eligible,
        checked_at: formatUtcTimestamp(nowUtc)
      };
    });
  }

  async function getIssuanceEligibility({ bookingId }) {
    return db.withConnection(async (conn) => {
      const booking = await bookingRepo.findById(conn, bookingId);
      if (!booking) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
      }
      if (booking.status !== 'CONFIRMED') {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Tiket hanya dapat diterbitkan untuk booking CONFIRMED.',
          statusCode: 409,
          retryable: false
        });
      }
      const finOp = await opRepo.findByBookingAndType(conn, { bookingId: booking.id, operationType: 'FINALIZE' });
      const items = await bookingRepo.listItemsByBookingId(conn, booking.id);
      return {
        schema_version: 1,
        booking_id: booking.id,
        customer_id: booking.customer_id,
        schedule_id: booking.schedule_id,
        reservation_id: booking.reservation_id,
        status: booking.status,
        issuance_status: booking.issuance_status,
        confirmed_at: formatUtcTimestamp(booking.confirmed_at),
        finalized_at: formatUtcTimestamp(booking.finalized_at),
        payment_id: booking.payment_id,
        verified_paid_at: formatUtcTimestamp(booking.verified_paid_at),
        trip_snapshot: bookingRepo.parseJsonColumn(booking.trip_snapshot),
        items: items.map(bookingRepo.toBookingItemDto),
        finalize_operation_id: finOp ? finOp.id : null
      };
    });
  }

  async function getBookingProjection({ bookingId, caller, actor }) {
    return db.withConnection(async (conn) => {
      const booking = await bookingRepo.findById(conn, bookingId);
      if (!booking) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
      }
      if (actor.role !== 'ADMIN' && booking.customer_id !== actor.id) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
      }
      const items = await bookingRepo.listItemsByBookingId(conn, booking.id);
      const includeContact = caller !== 'ticket-service';
      return bookingRepo.toBookingDetailBaseDto(booking, items, { includeContact });
    });
  }

  async function listBookingHistory({ actor, query }) {
    return db.withConnection(async (conn) => {
      const scopedCustomerId = actor.role === 'ADMIN' ? null : actor.id;
      const rows = await bookingRepo.listBookingsByScope(conn, {
        customerId: scopedCustomerId,
        status: query.status,
        scheduleId: query.scheduleId,
        fromUtc: query.fromUtc,
        toUtc: query.toUtc,
        limit: query.limit,
        offset: query.offset
      });
      const hasMore = rows.length > query.limit;
      const sliced = hasMore ? rows.slice(0, query.limit) : rows;
      return {
        items: sliced.map((row) => {
          const snapshot = bookingRepo.parseJsonColumn(row.trip_snapshot);
          const item = { ...bookingRepo.toBookingStatusDto(row),
            origin_city: snapshot ? snapshot.origin_city : null,
            destination_city: snapshot ? snapshot.destination_city : null,
            departure_at: snapshot ? snapshot.departure_at : null };
          if (actor.role === 'ADMIN') { item.customer_id = row.customer_id; }
          return item;
        }),
        pagination: { page: query.page, limit: query.limit, has_more: hasMore }
      };
    });
  }

  async function getMetrics({ startUtc, endUtc }) {
    return db.withConnection(async (conn) => {
      const m = await bookingRepo.queryMetrics(conn, { startUtc, endUtc });
      return {
        start_utc: formatUtcTimestamp(startUtc),
        end_utc: formatUtcTimestamp(endUtc),
        ...m
      };
    });
  }

  return Object.freeze({
    getPaymentEligibility,
    getIssuanceEligibility,
    getBookingProjection,
    listBookingHistory,
    getMetrics
  });
}

module.exports = { createProjectionService };
