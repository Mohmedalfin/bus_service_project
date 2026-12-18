const express = require('express');
const { AppError, createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createInternalRouter({ internalController, requireInternalService, db }) {
  const router = express.Router();

  function requireDb(_req, _res, next) {
    if (!db) {
      next(new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Database layanan pengguna belum siap.',
        statusCode: 503,
        retryable: false
      }));
      return;
    }
    next();
  }

  router.post(
    '/accounts/register',
    createJsonBodyMiddleware({ maxBytes: 8 * 1024 }),
    requireInternalService({ expectedScope: 'INT-01', requireActor: false }),
    requireDb,
    internalController.registerAccount
  );

  router.post(
    '/credentials/verify',
    createJsonBodyMiddleware({ maxBytes: 8 * 1024 }),
    requireInternalService({ expectedScope: 'INT-02', requireActor: false }),
    requireDb,
    internalController.verifyCredentials
  );

  router.get(
    '/identities/:user_id',
    createJsonBodyMiddleware({ maxBytes: 0 }),
    requireInternalService({ expectedScope: 'INT-03', requireActor: true }),
    requireDb,
    internalController.getIdentity
  );

  return router;
}

module.exports = { createInternalRouter };
