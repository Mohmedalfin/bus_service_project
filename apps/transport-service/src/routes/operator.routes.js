const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createOperatorRouter({ assignmentController, requireActiveRole }) {
  const router = express.Router();

  // Jadwal yang ditugaskan kepada petugas pada token (PUB-48)
  router.get('/schedules', createJsonBodyMiddleware({ maxBytes: 0 }), requireActiveRole('OPERATOR'), assignmentController.listOwnSchedules);

  return router;
}

module.exports = { createOperatorRouter };
