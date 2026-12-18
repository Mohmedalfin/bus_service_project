const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createInternalRouter({
  projectionController,
  reservationController,
  assignmentController,
  requireInternalService
}) {
  const router = express.Router();
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const commandBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });

  // Trip projections (INT-04..INT-06: service-only public reads)
  router.get(
    '/trips',
    noBody,
    requireInternalService({ expectedScope: 'INT-04', requireActor: false }),
    projectionController.searchTrips
  );
  router.get(
    '/trips/:schedule_id',
    noBody,
    requireInternalService({ expectedScope: 'INT-05', requireActor: false }),
    projectionController.getTripDetail
  );
  router.get(
    '/trips/:schedule_id/seats',
    noBody,
    requireInternalService({ expectedScope: 'INT-06', requireActor: false }),
    projectionController.getPublicSeatMap
  );

  // Reservation authority (INT-07..INT-11: Booking service-only)
  router.post(
    '/reservations/hold',
    commandBody,
    requireInternalService({ expectedScope: 'INT-07', requireActor: false }),
    reservationController.holdSeats
  );
  router.get(
    '/seat-operations/:operation_id',
    noBody,
    requireInternalService({ expectedScope: 'INT-08', requireActor: false }),
    reservationController.getSeatOperation
  );
  router.get(
    '/reservations/:reservation_id',
    noBody,
    requireInternalService({ expectedScope: 'INT-09', requireActor: false }),
    reservationController.getReservation
  );
  router.post(
    '/reservations/:reservation_id/finalize',
    commandBody,
    requireInternalService({ expectedScope: 'INT-10', requireActor: false }),
    reservationController.finalizeReservation
  );
  router.post(
    '/reservations/:reservation_id/release',
    commandBody,
    requireInternalService({ expectedScope: 'INT-11', requireActor: false }),
    reservationController.releaseReservation
  );

  // Assignment & check-in context (INT-12..INT-13: delegated active OPERATOR)
  router.get(
    '/schedules/:schedule_id/assignments/:operator_id',
    noBody,
    requireInternalService({ expectedScope: 'INT-12', requireActor: true, allowedActorRoles: ['OPERATOR'] }),
    assignmentController.getAssignmentEvidence
  );
  router.get(
    '/schedules/:schedule_id/checkin-context',
    noBody,
    requireInternalService({ expectedScope: 'INT-13', requireActor: true, allowedActorRoles: ['OPERATOR'] }),
    assignmentController.getCheckinContext
  );

  // Admin metrics (INT-14: delegated active ADMIN)
  router.get(
    '/metrics',
    noBody,
    requireInternalService({ expectedScope: 'INT-14', requireActor: true, allowedActorRoles: ['ADMIN'] }),
    projectionController.getMetrics
  );

  return router;
}

module.exports = { createInternalRouter };
