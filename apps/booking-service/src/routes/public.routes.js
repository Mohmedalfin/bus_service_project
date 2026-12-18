const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createPublicRouter({ publicController, requireActiveUser }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const defaultBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });

  // PUB-29: Customer creates booking
  router.post(
    '/',
    defaultBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.createBooking
  );

  // PUB-30: Customer owner or Admin reads booking status
  router.get(
    '/:booking_id/status',
    noBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER', 'ADMIN'] }),
    publicController.getBookingStatus
  );

  // PUB-31: Customer owner cancels booking
  router.post(
    '/:booking_id/cancel',
    defaultBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.cancelBooking
  );

  return router;
}

module.exports = { createPublicRouter };
