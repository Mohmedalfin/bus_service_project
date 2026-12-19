const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createAdminUsersRouter({ adminUsersController, requireActiveActor }) {
  const router = express.Router();
  const requireAdmin = requireActiveActor({ allowedRoles: ['ADMIN'] });

  router.post(
    '/operators',
    createJsonBodyMiddleware({ maxBytes: 8 * 1024 }),
    requireAdmin,
    adminUsersController.createOperator
  );

  router.get(
    '/operators',
    createJsonBodyMiddleware({ maxBytes: 0 }),
    requireAdmin,
    adminUsersController.listOperators
  );

  router.patch(
    '/operators/:id/status',
    createJsonBodyMiddleware({ maxBytes: 64 * 1024 }),
    requireAdmin,
    adminUsersController.updateOperatorStatus
  );

  return router;
}

module.exports = { createAdminUsersRouter };
