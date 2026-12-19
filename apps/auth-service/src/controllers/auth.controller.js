const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  validateRegisterRequest,
  validateLoginRequest
} = require('../validators/auth.validator');

function createAuthController({ authService }) {
  async function register(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateRegisterRequest(req.body, req.get('idempotency-key'));
      const result = await authService.register({
        ...input,
        context: req.context
      });
      sendSuccess(res, req, result.statusCode, result.user);
    } catch (err) {
      next(err);
    }
  }

  async function login(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateLoginRequest(req.body);
      const result = await authService.login({
        ...input,
        context: req.context
      });
      sendSuccess(res, req, result.statusCode, result.payload);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    register,
    login
  });
}

module.exports = { createAuthController };
