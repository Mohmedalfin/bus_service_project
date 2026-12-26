const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createAdminRouter({
  fleetController,
  routeController,
  scheduleController,
  assignmentController,
  requireActiveRole
}) {
  const router = express.Router();
  const adminGuard = requireActiveRole('ADMIN');
  const noBody = createJsonBodyMiddleware({ maxBytes: 0 });
  const defaultBody = createJsonBodyMiddleware({ maxBytes: 64 * 1024 });
  const layoutBody = createJsonBodyMiddleware({ maxBytes: 256 * 1024 });

  // Fleets (PUB-08..PUB-12)
  router.post('/fleets', layoutBody, adminGuard, fleetController.createFleet);
  router.get('/fleets', noBody, adminGuard, fleetController.listFleets);
  router.get('/fleets/:id', noBody, adminGuard, fleetController.getFleet);
  router.patch('/fleets/:id', defaultBody, adminGuard, fleetController.updateFleet);
  router.put('/fleets/:id/layout', layoutBody, adminGuard, fleetController.replaceLayout);

  // Routes (PUB-13..PUB-16)
  router.post('/routes', defaultBody, adminGuard, routeController.createRoute);
  router.get('/routes', noBody, adminGuard, routeController.listRoutes);
  router.get('/routes/:id', noBody, adminGuard, routeController.getRoute);
  router.patch('/routes/:id', defaultBody, adminGuard, routeController.updateRoute);

  // Schedules (PUB-17..PUB-22)
  router.post('/schedules', defaultBody, adminGuard, scheduleController.createSchedule);
  router.get('/schedules', noBody, adminGuard, scheduleController.listSchedules);
  router.get('/schedules/:id', noBody, adminGuard, scheduleController.getSchedule);
  router.patch('/schedules/:id', defaultBody, adminGuard, scheduleController.updateSchedule);
  router.post('/schedules/:id/publish', defaultBody, adminGuard, scheduleController.publishSchedule);
  router.post('/schedules/:id/cancel', defaultBody, adminGuard, scheduleController.cancelSchedule);

  // Operator assignments (PUB-23..PUB-25)
  router.get('/schedules/:id/operators', noBody, adminGuard, assignmentController.listAssignments);
  router.put('/schedules/:id/operators/:operator_id', defaultBody, adminGuard, assignmentController.assignOperator);
  router.delete('/schedules/:id/operators/:operator_id', noBody, adminGuard, assignmentController.revokeOperator);

  return router;
}

module.exports = { createAdminRouter };
