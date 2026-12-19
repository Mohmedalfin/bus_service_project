const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  assertAllowedQueryKeys,
  validateUuidParam,
  validateCloseCommand,
  validateReconciliationCaseCommand,
  validateMetricsQuery
} = require('../validators/payment.validator');

function createInternalPaymentController({ closureService, deliveryService }) {
  async function closeBookingPayment(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const command = validateCloseCommand(req.body);
      const result = await closureService.closeBookingPayment({ bookingId, command });
      sendSuccess(res, req, result.statusCode, result.evidence);
    } catch (err) {
      next(err);
    }
  }

  async function getCloseEvidence(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      assertAllowedQueryKeys(req.query, ['operation_id']);
      const operationId = validateUuidParam(String(req.query.operation_id || '').trim(), 'operation_id');
      const evidence = await closureService.getCloseEvidence({ bookingId, operationId });
      sendSuccess(res, req, 200, evidence);
    } catch (err) {
      next(err);
    }
  }

  async function getPaymentFact(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const fact = await deliveryService.getPaymentFact({ bookingId });
      sendSuccess(res, req, 200, fact);
    } catch (err) {
      next(err);
    }
  }

  async function getBookingProjection(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const data = await deliveryService.getBookingPaymentProjection({ bookingId, actor: req.actor });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function getMetrics(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateMetricsQuery(req.query);
      const metrics = await deliveryService.getMetrics(query);
      sendSuccess(res, req, 200, metrics);
    } catch (err) {
      next(err);
    }
  }

  async function createReconciliationCase(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const command = validateReconciliationCaseCommand(req.body);
      const result = await deliveryService.createReconciliationCase({ bookingId, command });
      sendSuccess(res, req, result.statusCode, result.data);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    closeBookingPayment,
    getCloseEvidence,
    getPaymentFact,
    getBookingProjection,
    getMetrics,
    createReconciliationCase
  });
}

module.exports = { createInternalPaymentController };
