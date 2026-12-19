const { AppError } = require('@travel-booking/shared-utils');
const ticketRepo = require('../repositories/ticket.repository');

function createTicketService({ db, internalClients }) {
  async function listOwnerBookingTickets({ bookingId, actor, context }) {
    const projection = await internalClients.getBookingProjection({
      bookingId,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (projection.customer_id && projection.customer_id !== actor.id) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Pemesanan tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }

    const rows = await db.withConnection((conn) => ticketRepo.listTicketsByBookingId(conn, bookingId));
    const ownedRows = rows.filter((row) => row.customer_id === actor.id);
    return {
      booking_id: bookingId,
      issuance_status: projection.issuance_status || (ownedRows.length > 0 ? 'ISSUED' : 'NONE'),
      tickets: ownedRows.map(ticketRepo.toTicketSummaryDto)
    };
  }

  async function getOwnerTicketDetail({ ticketId, actor }) {
    const row = await db.withConnection((conn) => ticketRepo.findTicketByIdAndCustomer(conn, {
      ticketId,
      customerId: actor.id
    }));
    if (!row) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Tiket tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }
    return ticketRepo.toTicketOwnerDto(row);
  }

  return Object.freeze({
    listOwnerBookingTickets,
    getOwnerTicketDetail
  });
}

module.exports = { createTicketService };
