const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createInternalRouter({ internalController, requireInternalService }) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const commandBody = createJsonBodyMiddleware({ maxBytes: 16 * 1024 });

  // INT-26: Idempotent ticket issuance by Booking Service.
  router.post(
    '/issuances',
    commandBody,
    requireInternalService({ expectedScope: 'INT-26', requireActor: false }),
    internalController.issueTickets
  );

  // INT-27: Read issuance receipt by operation_id and booking_id.
  router.get(
    '/issuances/:operation_id',
    noBody,
    requireInternalService({ expectedScope: 'INT-27', requireActor: false }),
    internalController.getIssuanceReceipt
  );

  // INT-28: Read-only ticket resolution for operator validation.
  router.post(
    '/tickets/resolve',
    commandBody,
    requireInternalService({ expectedScope: 'INT-28', requireActor: true, allowedActorRoles: ['OPERATOR'] }),
    internalController.resolveTicket
  );

  // INT-29: Atomic single-use check-in command.
  router.post(
    '/tickets/check-in',
    commandBody,
    requireInternalService({ expectedScope: 'INT-29', requireActor: true, allowedActorRoles: ['OPERATOR'] }),
    internalController.checkinTicket
  );

  // INT-30: Booking tickets summary projection for Aggregation Service.
  router.get(
    '/bookings/:booking_id/projection',
    noBody,
    requireInternalService({ expectedScope: 'INT-30', requireActor: true, allowedActorRoles: ['CUSTOMER', 'ADMIN'] }),
    internalController.getBookingProjection
  );

  // INT-31: Schedule passenger manifest for assigned operator via Aggregation Service.
  router.get(
    '/schedules/:schedule_id/manifest',
    noBody,
    requireInternalService({ expectedScope: 'INT-31', requireActor: true, allowedActorRoles: ['OPERATOR'] }),
    internalController.getScheduleManifest
  );

  // INT-32: Ticket issuance & check-in metrics for Admin dashboard via Aggregation Service.
  router.get(
    '/metrics',
    noBody,
    requireInternalService({ expectedScope: 'INT-32', requireActor: true, allowedActorRoles: ['ADMIN'] }),
    internalController.getMetrics
  );

  return router;
}

module.exports = { createInternalRouter };
