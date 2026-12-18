const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  validateUuidParam,
  validatePaymentDelivery,
  validateHistoryQuery,
  validateMetricsQuery
} = require('../validators/booking.validator');

function createInternalBookingController({ paymentInboxService, projectionService }) {
  async function getPaymentEligibility(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const evidence = await projectionService.getPaymentEligibility({ bookingId, actor: req.actor });
      sendSuccess(res, req, 200, evidence);
    } catch (err) {
      next(err);
    }
  }

  async function receivePaymentEvent(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const delivery = validatePaymentDelivery(req.body);
      const receipt = await paymentInboxService.processPaymentDelivery({
        delivery,
        caller: req.serviceAuth.caller,
        context: req.context
      });
      sendSuccess(res, req, 200, receipt);
    } catch (err) {
      next(err);
    }
  }

  async function getIssuanceEligibility(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const evidence = await projectionService.getIssuanceEligibility({ bookingId });
      sendSuccess(res, req, 200, evidence);
    } catch (err) {
      next(err);
    }
  }

  async function getBookingProjection(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const data = await projectionService.getBookingProjection({
        bookingId,
        caller: req.serviceAuth.caller,
        actor: req.actor
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function listBookings(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateHistoryQuery(req.query);
      const result = await projectionService.listBookingHistory({ actor: req.actor, query });
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getMetrics(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateMetricsQuery(req.query);
      const metrics = await projectionService.getMetrics(query);
      sendSuccess(res, req, 200, metrics);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    getPaymentEligibility,
    receivePaymentEvent,
    getIssuanceEligibility,
    getBookingProjection,
    listBookings,
    getMetrics
  });
}

module.exports = { createInternalBookingController };
