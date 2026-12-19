const { sendSuccess } = require('@travel-booking/shared-utils');
const { assertUuidV4 } = require('../validators/ticket.validator');

function createPublicTicketController({ ticketService }) {
  async function listBookingTickets(req, res, next) {
    try {
      const bookingId = assertUuidV4(req.params.booking_id, 'booking_id');
      const data = await ticketService.listOwnerBookingTickets({
        bookingId,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function getTicketDetail(req, res, next) {
    try {
      const ticketId = assertUuidV4(req.params.ticket_id, 'ticket_id');
      const data = await ticketService.getOwnerTicketDetail({
        ticketId,
        actor: req.actor
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    listBookingTickets,
    getTicketDetail
  });
}

module.exports = { createPublicTicketController };
