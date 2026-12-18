const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createPublicRouter({ publicController, requireActiveUser }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const defaultBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });

  // Customer payment routes (PUB-32, PUB-33)
  router.post(
    '/bookings/:booking_id/payment',
    defaultBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.initiatePayment
  );
  router.get(
    '/bookings/:booking_id/payment',
    noBody,
    requireActiveUser({ allowedRoles: ['CUSTOMER'] }),
    publicController.getCustomerPayment
  );

  // Admin payment & case read routes (PUB-34..PUB-37)
  router.get(
    '/admin/payments',
    noBody,
    requireActiveUser({ allowedRoles: ['ADMIN'] }),
    publicController.listAdminPayments
  );
  router.get(
    '/admin/payments/:payment_id',
    noBody,
    requireActiveUser({ allowedRoles: ['ADMIN'] }),
    publicController.getAdminPayment
  );
  router.get(
    '/admin/payment-cases',
    noBody,
    requireActiveUser({ allowedRoles: ['ADMIN'] }),
    publicController.listAdminCases
  );
  router.get(
    '/admin/payment-cases/:case_id',
    noBody,
    requireActiveUser({ allowedRoles: ['ADMIN'] }),
    publicController.getAdminCase
  );

  // Midtrans provider webhook (PUB-38, no access JWT; strict JSON + SHA-512 signature)
  router.post(
    '/webhooks/midtrans',
    defaultBody,
    publicController.handleMidtransWebhook
  );

  return router;
}

module.exports = { createPublicRouter };
