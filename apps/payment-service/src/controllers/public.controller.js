const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  ALLOWED_PAYMENT_STATUSES,
  ALLOWED_CASE_STATUSES,
  validateUuidParam,
  validateEmptyBody,
  validateMidtransWebhookPayload,
  validateAdminListQuery
} = require('../validators/payment.validator');

function createPublicPaymentController({ checkoutService, notificationService, deliveryService }) {
  async function initiatePayment(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      validateEmptyBody(req.body);
      const result = await checkoutService.initiatePayment({
        bookingId,
        actor: req.actor,
        context: req.context
      });
      if (result.location) {
        res.setHeader('Location', result.location);
      }
      sendSuccess(res, req, result.statusCode, result.data);
    } catch (err) {
      next(err);
    }
  }

  async function getCustomerPayment(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const result = await checkoutService.getCustomerPayment({
        bookingId,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, result.data, result.extraMeta);
    } catch (err) {
      next(err);
    }
  }

  async function listAdminPayments(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateAdminListQuery(req.query, ALLOWED_PAYMENT_STATUSES);
      const result = await deliveryService.listAdminPayments(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getAdminPayment(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const paymentId = validateUuidParam(req.params.payment_id, 'payment_id');
      const payment = await deliveryService.getAdminPayment(paymentId);
      sendSuccess(res, req, 200, payment);
    } catch (err) {
      next(err);
    }
  }

  async function listAdminCases(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateAdminListQuery(req.query, ALLOWED_CASE_STATUSES);
      const result = await deliveryService.listAdminCases(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getAdminCase(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const caseId = validateUuidParam(req.params.case_id, 'case_id');
      const item = await deliveryService.getAdminCase(caseId);
      sendSuccess(res, req, 200, item);
    } catch (err) {
      next(err);
    }
  }

  async function handleMidtransWebhook(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const payload = validateMidtransWebhookPayload(req.body);
      const ack = await notificationService.handleMidtransWebhook({ payload });
      res.status(200).json(ack);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    initiatePayment,
    getCustomerPayment,
    listAdminPayments,
    getAdminPayment,
    listAdminCases,
    getAdminCase,
    handleMidtransWebhook
  });
}

module.exports = { createPublicPaymentController };
