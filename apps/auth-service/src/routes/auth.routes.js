const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createAuthRouter({ authController }) {
  const router = express.Router();
  const authBodyGuard = createJsonBodyMiddleware({ maxBytes: 8 * 1024 });

  router.post('/register', authBodyGuard, authController.register);
  router.post('/login', authBodyGuard, authController.login);

  return router;
}

module.exports = { createAuthRouter };
