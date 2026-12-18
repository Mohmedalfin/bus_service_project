const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateScanBody, extractIdempotencyKey } = require('../validators/scan.validator');

function createOperatorController({ validationService }) {
  async function validateTicket(req, res, next) {
    try {
      const { scheduleId, qrCode } = validateScanBody(req.body, { strictQr: false });
      const data = await validationService.validateTicket({
        scheduleId,
        qrCode,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function checkinTicket(req, res, next) {
    try {
      const operationId = extractIdempotencyKey(req);
      const { scheduleId, qrCode } = validateScanBody(req.body, { strictQr: true });
      const data = await validationService.checkinTicket({
        operationId,
        scheduleId,
        qrCode,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    validateTicket,
    checkinTicket
  });
}

module.exports = { createOperatorController };
