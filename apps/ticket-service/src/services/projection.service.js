const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');
const ticketRepo = require('../repositories/ticket.repository');

function createProjectionService({ db, internalClients }) {
  async function getBookingTicketsProjection({ bookingId, actor, context }) {
    const projection = await internalClients.getBookingProjection({
      bookingId,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (actor.role !== 'ADMIN' && projection.customer_id && projection.customer_id !== actor.id) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Pemesanan tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }

    const rows = await db.withConnection((conn) => ticketRepo.listTicketsByBookingId(conn, bookingId));
    const ownedRows = rows.filter((row) => actor.role === 'ADMIN' || row.customer_id === actor.id);
    return {
      booking_id: bookingId,
      tickets: ownedRows.map(ticketRepo.toTicketSummaryDto)
    };
  }

  async function getScheduleManifest({ scheduleId, actor, pagination, context }) {
    const evidence = await internalClients.getAssignmentEvidence({
      scheduleId,
      operatorId: actor.id,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (!evidence || evidence.assigned !== true) {
      throw new AppError({
        code: 'FORBIDDEN',
        message: 'Operator tidak ditugaskan pada jadwal ini.',
        statusCode: 403,
        retryable: false
      });
    }

    const rows = await db.withConnection((conn) => ticketRepo.listManifestBySchedule(conn, {
      scheduleId,
      limit: pagination.limit,
      offset: pagination.offset
    }));
    const hasMore = rows.length > pagination.limit;
    const pageRows = hasMore ? rows.slice(0, pagination.limit) : rows;
    return {
      items: pageRows.map(ticketRepo.toManifestItemDto),
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        has_more: hasMore
      }
    };
  }

  async function getMetrics({ startUtc, endUtc }) {
    const counts = await db.withConnection((conn) => ticketRepo.queryMetrics(conn, { startUtc, endUtc }));
    return {
      start_utc: formatUtcTimestamp(startUtc),
      end_utc: formatUtcTimestamp(endUtc),
      tickets_issued: counts.tickets_issued,
      checkins: counts.checkins
    };
  }

  return Object.freeze({
    getBookingTicketsProjection,
    getScheduleManifest,
    getMetrics
  });
}

module.exports = { createProjectionService };
