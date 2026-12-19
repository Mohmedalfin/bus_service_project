const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateUuidParam } = require('../validators/common.validator');
const {
  validateTripSearchQuery,
  validateMetricsQuery
} = require('../validators/projection.validator');

function createProjectionController({ projectionService }) {
  async function searchTrips(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateTripSearchQuery(req.query);
      const result = await projectionService.searchTrips(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getTripDetail(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.schedule_id, 'schedule_id');
      const trip = await projectionService.getTripDetail(scheduleId);
      sendSuccess(res, req, 200, trip);
    } catch (err) {
      next(err);
    }
  }

  async function getPublicSeatMap(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.schedule_id, 'schedule_id');
      const seatMap = await projectionService.getPublicSeatMap(scheduleId);
      sendSuccess(res, req, 200, seatMap);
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
    searchTrips,
    getTripDetail,
    getPublicSeatMap,
    getMetrics
  });
}

module.exports = { createProjectionController };
