const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  validateRegisterInput,
  validateLoginInput,
  validateUuidParam
} = require('../validators/user.validator');

function createInternalController({ accountsService, credentialsService, identityService }) {
  async function registerAccount(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateRegisterInput(req.body, { requireBodyIdempotencyKey: true });
      const result = await accountsService.createAccountWithIdempotency({
        operationType: 'REGISTER_CUSTOMER',
        role: 'CUSTOMER',
        callerScope: accountsService.buildPublicRegisterScope(input.email),
        idempotencyKey: input.idempotencyKey,
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        phone: input.phone,
        actorUserId: null,
        actorService: req.serviceAuth.caller,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, result.statusCode, result.user);
    } catch (err) {
      next(err);
    }
  }

  async function verifyCredentials(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateLoginInput(req.body);
      const user = await credentialsService.verifyLoginCredentials(input);
      sendSuccess(res, req, 200, user);
    } catch (err) {
      next(err);
    }
  }

  async function getIdentity(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const targetUserId = validateUuidParam(req.params.user_id, 'user_id');
      const identity = await identityService.lookupActiveIdentity({
        caller: req.serviceAuth.caller,
        actorClaims: req.actorClaims,
        targetUserId
      });
      sendSuccess(res, req, 200, identity);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    registerAccount,
    verifyCredentials,
    getIdentity
  });
}

module.exports = { createInternalController };
