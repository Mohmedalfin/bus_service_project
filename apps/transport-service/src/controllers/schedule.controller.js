const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateUuidParam } = require('../validators/common.validator');
const {
  validateScheduleCreate,
  validateSchedulePatch,
  validateEmptyCommandBody,
  validateScheduleListQuery
} = require('../validators/schedule.validator');

function createScheduleController({ scheduleService }) {
  async function createSchedule(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateScheduleCreate(req.body);
      const schedule = await scheduleService.createDraftSchedule({
        input,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 201, schedule);
    } catch (err) {
      next(err);
    }
  }

  async function listSchedules(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateScheduleListQuery(req.query);
      const result = await scheduleService.listSchedules(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getSchedule(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      const schedule = await scheduleService.getScheduleById(scheduleId);
      sendSuccess(res, req, 200, schedule);
    } catch (err) {
      next(err);
    }
  }

  async function updateSchedule(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      const patch = validateSchedulePatch(req.body);
      const schedule = await scheduleService.updateDraftSchedule({
        scheduleId,
        patch,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, schedule);
    } catch (err) {
      next(err);
    }
  }

  async function publishSchedule(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      validateEmptyCommandBody(req.body);
      const schedule = await scheduleService.publishSchedule({
        scheduleId,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, schedule);
    } catch (err) {
      next(err);
    }
  }

  async function cancelSchedule(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      validateEmptyCommandBody(req.body);
      const schedule = await scheduleService.cancelSchedule({
        scheduleId,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, schedule);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    createSchedule,
    listSchedules,
    getSchedule,
    updateSchedule,
    publishSchedule,
    cancelSchedule
  });
}

module.exports = { createScheduleController };
