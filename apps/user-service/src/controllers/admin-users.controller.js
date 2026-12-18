const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  validateIdempotencyKey,
  validateRegisterInput,
  validateOperatorListQuery,
  validateStatusPatchInput,
  validateUuidParam
} = require('../validators/user.validator');

function createAdminUsersController({ operatorsService }) {
  async function createOperator(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const idempotencyKey = validateIdempotencyKey(req.get('idempotency-key'));
      const payload = validateRegisterInput(req.body);
      const result = await operatorsService.provisionOperator({
        adminId: req.actor.id,
        idempotencyKey,
        payload,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, result.statusCode, result.user);
    } catch (err) {
      next(err);
    }
  }

  async function listOperators(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateOperatorListQuery(req.query);
      const result = await operatorsService.listOperators(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function updateOperatorStatus(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const targetId = validateUuidParam(req.params.id, 'id');
      const { status } = validateStatusPatchInput(req.body);
      const updated = await operatorsService.updateOperatorStatus({
        adminId: req.actor.id,
        targetId,
        nextStatus: status,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, updated);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    createOperator,
    listOperators,
    updateOperatorStatus
  });
}

module.exports = { createAdminUsersController };
