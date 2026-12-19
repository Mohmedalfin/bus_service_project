const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateUuidParam } = require('../validators/common.validator');
const {
  validateHoldCommand,
  validateFinalizeCommand,
  validateReleaseCommand,
  validateBookingBindingQuery
} = require('../validators/reservation.validator');

function createReservationController({ reservationService, bookingMaxSeats = 4 }) {
  async function holdSeats(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const command = validateHoldCommand(req.body, { maxSeats: bookingMaxSeats });
      const receipt = await reservationService.holdSeats({
        caller: req.serviceAuth.caller,
        command
      });
      sendSuccess(res, req, 200, receipt);
    } catch (err) {
      next(err);
    }
  }

  async function getSeatOperation(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const operationId = validateUuidParam(req.params.operation_id, 'operation_id');
      const { bookingId } = validateBookingBindingQuery(req.query);
      const receipt = await reservationService.getSeatOperationReceipt({ operationId, bookingId });
      sendSuccess(res, req, 200, receipt);
    } catch (err) {
      next(err);
    }
  }

  async function getReservation(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const reservationId = validateUuidParam(req.params.reservation_id, 'reservation_id');
      const { bookingId } = validateBookingBindingQuery(req.query);
      const evidence = await reservationService.getReservationEvidence({ reservationId, bookingId });
      sendSuccess(res, req, 200, evidence);
    } catch (err) {
      next(err);
    }
  }

  async function finalizeReservation(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const command = validateFinalizeCommand(req.body, req.params.reservation_id);
      const receipt = await reservationService.finalizeReservation({
        caller: req.serviceAuth.caller,
        command
      });
      sendSuccess(res, req, 200, receipt);
    } catch (err) {
      next(err);
    }
  }

  async function releaseReservation(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const command = validateReleaseCommand(req.body, req.params.reservation_id);
      const receipt = await reservationService.releaseReservation({
        caller: req.serviceAuth.caller,
        command
      });
      sendSuccess(res, req, 200, receipt);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    holdSeats,
    getSeatOperation,
    getReservation,
    finalizeReservation,
    releaseReservation
  });
}

module.exports = { createReservationController };
