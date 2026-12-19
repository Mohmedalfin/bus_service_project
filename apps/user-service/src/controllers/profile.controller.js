const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateProfilePatchInput } = require('../validators/user.validator');

function createProfileController({ profileService }) {
  async function getMe(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const user = await profileService.getOwnProfile(req.actor.id);
      sendSuccess(res, req, 200, user);
    } catch (err) {
      next(err);
    }
  }

  async function patchMe(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const patch = validateProfilePatchInput(req.body);
      const updated = await profileService.updateOwnProfile({
        actorId: req.actor.id,
        actorRole: req.actor.role,
        patch,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, updated);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({ getMe, patchMe });
}

module.exports = { createProfileController };
