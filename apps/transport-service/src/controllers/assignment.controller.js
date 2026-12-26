const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  assertAllowedQueryKeys,
  validateUuidParam,
  validatePaginationQuery
} = require('../validators/common.validator');
const { validateEmptyCommandBody, validateOwnScheduleListQuery } = require('../validators/schedule.validator');
const { validateCheckinContextQuery } = require('../validators/projection.validator');

function createAssignmentController({ assignmentService }) {
  async function listAssignments(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      assertAllowedQueryKeys(req.query, ['page', 'limit']);
      const pagination = validatePaginationQuery(req.query);
      const result = await assignmentService.listActiveAssignments({
        scheduleId,
        ...pagination
      });
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function assignOperator(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      const operatorId = validateUuidParam(req.params.operator_id, 'operator_id');
      validateEmptyCommandBody(req.body);
      const result = await assignmentService.assignOperator({
        scheduleId,
        operatorId,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, result);
    } catch (err) {
      next(err);
    }
  }

  async function revokeOperator(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.id, 'id');
      const operatorId = validateUuidParam(req.params.operator_id, 'operator_id');
      const result = await assignmentService.revokeOperator({
        scheduleId,
        operatorId,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, result);
    } catch (err) {
      next(err);
    }
  }

  async function listOwnSchedules(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateOwnScheduleListQuery(req.query);
      const result = await assignmentService.listOwnSchedules({ operatorId: req.actor.id, ...query });
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getAssignmentEvidence(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.schedule_id, 'schedule_id');
      const operatorId = validateUuidParam(req.params.operator_id, 'operator_id');
      const evidence = await assignmentService.getAssignmentEvidence({
        scheduleId,
        operatorId,
        actor: req.actor
      });
      sendSuccess(res, req, 200, evidence);
    } catch (err) {
      next(err);
    }
  }

  async function getCheckinContext(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const scheduleId = validateUuidParam(req.params.schedule_id, 'schedule_id');
      const { operatorId } = validateCheckinContextQuery(req.query);
      const context = await assignmentService.getCheckinContext({
        scheduleId,
        operatorId,
        actor: req.actor
      });
      sendSuccess(res, req, 200, context);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    listAssignments,
    listOwnSchedules,
    assignOperator,
    revokeOperator,
    getAssignmentEvidence,
    getCheckinContext
  });
}

module.exports = { createAssignmentController };
