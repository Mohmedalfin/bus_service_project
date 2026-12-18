const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createPublicRouter({ publicController, requireActiveUser }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });

  // PUB-39: List customer's tickets for a booking (no QR).
  router.get(
    '/bookings/:booking_id/tickets',
    noBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.listBookingTickets
  );

  // PUB-40: Owner-only ticket detail including canonical QR code.
  router.get(
    '/tickets/:ticket_id',
    noBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.getTicketDetail
  );

  return router;
}

module.exports = { createPublicRouter };
