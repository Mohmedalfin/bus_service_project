const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createInternalRouter({ internalController, requireInternalService }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const commandBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });

  // INT-21, INT-22: Booking payment fence close & status
  router.post(
    '/bookings/:booking_id/close',
    commandBody,
    requireInternalService({ expectedScope: 'INT-21', requireActor: false }),
    internalController.closeBookingPayment
  );
  router.get(
    '/bookings/:booking_id/close',
    noBody,
    requireInternalService({ expectedScope: 'INT-22', requireActor: false }),
    internalController.getCloseEvidence
  );

  // INT-23: Committed PaymentFact read
  router.get(
    '/bookings/:booking_id/fact',
    noBody,
    requireInternalService({ expectedScope: 'INT-23', requireActor: false }),
    internalController.getPaymentFact
  );

  // INT-24: Aggregation booking payment projection (CUSTOMER owner or ADMIN)
  router.get(
    '/bookings/:booking_id/projection',
    noBody,
    requireInternalService({ expectedScope: 'INT-24', requireActor: true, allowedActorRoles: ['CUSTOMER', 'ADMIN'] }),
    internalController.getBookingProjection
  );

  // INT-25: Aggregation admin metrics
  router.get(
    '/metrics',
    noBody,
    requireInternalService({ expectedScope: 'INT-25', requireActor: true, allowedActorRoles: ['ADMIN'] }),
    internalController.getMetrics
  );

  // INT-33: Booking idempotent reconciliation case creation
  router.post(
    '/bookings/:booking_id/reconciliation-cases',
    commandBody,
    requireInternalService({ expectedScope: 'INT-33', requireActor: false }),
    internalController.createReconciliationCase
  );

  return router;
}

module.exports = { createInternalRouter };
