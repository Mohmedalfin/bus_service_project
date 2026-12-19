const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createOperatorRouter({ operatorController, requireActiveOperator }) {
  const router = express.Router();
  const scanBody = createJsonBodyMiddleware({ maxBytes: 16 * 1024 });

  // PUB-41: Read-only ticket validation for assigned operator.
  router.post('/validate', scanBody, requireActiveOperator, operatorController.validateTicket);

  // PUB-42: Atomic single-use check-in for assigned operator.
  router.post('/check-in', scanBody, requireActiveOperator, operatorController.checkinTicket);

  return router;
}

module.exports = { createOperatorRouter };
