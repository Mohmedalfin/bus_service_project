const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createInternalRouter({ internalController, requireInternalService }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const commandBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });

  // INT-15: Payment eligibility (Payment + CUSTOMER owner)
  router.get(
    '/bookings/:booking_id/payment-eligibility',
    noBody,
    requireInternalService({ expectedScope: 'INT-15', requireActor: true, allowedActorRoles: ['CUSTOMER'] }),
    internalController.getPaymentEligibility
  );

  // INT-16: Verified payment delivery inbox (Payment service-only)
  router.post(
    '/payment-events',
    commandBody,
    requireInternalService({ expectedScope: 'INT-16', requireActor: false }),
    internalController.receivePaymentEvent
  );

  // INT-17: Ticket issuance eligibility (Ticket service-only)
  router.get(
    '/bookings/:booking_id/issuance-eligibility',
    noBody,
    requireInternalService({ expectedScope: 'INT-17', requireActor: false }),
    internalController.getIssuanceEligibility
  );

  // INT-18: Booking projection (Aggregation / Ticket + CUSTOMER or ADMIN)
  router.get(
    '/bookings/:booking_id/projection',
    noBody,
    requireInternalService({ expectedScope: 'INT-18', requireActor: true, allowedActorRoles: ['CUSTOMER', 'ADMIN'] }),
    internalController.getBookingProjection
  );

  // INT-19: Booking history list (Aggregation + CUSTOMER or ADMIN)
  router.get(
    '/bookings',
    noBody,
    requireInternalService({ expectedScope: 'INT-19', requireActor: true, allowedActorRoles: ['CUSTOMER', 'ADMIN'] }),
    internalController.listBookings
  );

  // INT-20: Booking metrics (Aggregation + ADMIN)
  router.get(
    '/metrics',
    noBody,
    requireInternalService({ expectedScope: 'INT-20', requireActor: true, allowedActorRoles: ['ADMIN'] }),
    internalController.getMetrics
  );

  return router;
}

module.exports = { createInternalRouter };
