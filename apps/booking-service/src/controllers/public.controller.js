const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  validateUuidParam,
  validateCreateBooking,
  validateEmptyBody
} = require('../validators/booking.validator');

function createPublicBookingController({ bookingService, bookingMaxSeats = 4 }) {
  async function createBooking(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateCreateBooking(req.body, req.get('idempotency-key'), { maxSeats: bookingMaxSeats });
      const result = await bookingService.createBooking({
        input,
        actor: req.actor,
        context: req.context
      });
      if (result.location) {
        res.setHeader('Location', result.location);
      }
      sendSuccess(res, req, result.statusCode, result.booking);
    } catch (err) {
      next(err);
    }
  }

  async function getBookingStatus(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      const status = await bookingService.getBookingStatus({ bookingId, actor: req.actor });
      sendSuccess(res, req, 200, status);
    } catch (err) {
      next(err);
    }
  }

  async function cancelBooking(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const bookingId = validateUuidParam(req.params.booking_id, 'booking_id');
      validateEmptyBody(req.body);
      const result = await bookingService.cancelBooking({
        bookingId,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, result.statusCode, result.booking);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    createBooking,
    getBookingStatus,
    cancelBooking
  });
}

module.exports = { createPublicBookingController };
