const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createProfileRouter({ profileController, requireActiveActor }) {
  const router = express.Router();

  router.get(
    '/me',
    createJsonBodyMiddleware({ maxBytes: 0 }),
    requireActiveActor(),
    profileController.getMe
  );

  router.patch(
    '/me',
    createJsonBodyMiddleware({ maxBytes: 64 * 1024 }),
    requireActiveActor(),
    profileController.patchMe
  );

  return router;
}

module.exports = { createProfileRouter };
