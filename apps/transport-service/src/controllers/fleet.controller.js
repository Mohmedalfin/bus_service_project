const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateUuidParam } = require('../validators/common.validator');
const {
  validateFleetCreate,
  validateFleetPatch,
  validateFleetLayoutReplace,
  validateFleetListQuery
} = require('../validators/fleet.validator');

function createFleetController({ fleetService }) {
  async function createFleet(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateFleetCreate(req.body);
      const fleet = await fleetService.createFleet({
        input,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 201, fleet);
    } catch (err) {
      next(err);
    }
  }

  async function listFleets(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateFleetListQuery(req.query);
      const result = await fleetService.listFleets(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getFleet(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const fleetId = validateUuidParam(req.params.id, 'id');
      const fleet = await fleetService.getFleetById(fleetId);
      sendSuccess(res, req, 200, fleet);
    } catch (err) {
      next(err);
    }
  }

  async function updateFleet(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const fleetId = validateUuidParam(req.params.id, 'id');
      const patch = validateFleetPatch(req.body);
      const fleet = await fleetService.updateFleet({
        fleetId,
        patch,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, fleet);
    } catch (err) {
      next(err);
    }
  }

  async function replaceLayout(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const fleetId = validateUuidParam(req.params.id, 'id');
      const layout = validateFleetLayoutReplace(req.body);
      const fleet = await fleetService.replaceFleetLayout({
        fleetId,
        layout,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, fleet);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    createFleet,
    listFleets,
    getFleet,
    updateFleet,
    replaceLayout
  });
}

module.exports = { createFleetController };
