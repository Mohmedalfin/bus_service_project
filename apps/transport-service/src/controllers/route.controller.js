const { sendSuccess } = require('@travel-booking/shared-utils');
const { validateUuidParam } = require('../validators/common.validator');
const {
  validateRouteCreate,
  validateRoutePatch,
  validateRouteListQuery
} = require('../validators/route.validator');

function createRouteController({ routeService }) {
  async function createRoute(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const input = validateRouteCreate(req.body);
      const route = await routeService.createRoute({
        input,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 201, route);
    } catch (err) {
      next(err);
    }
  }

  async function listRoutes(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const query = validateRouteListQuery(req.query);
      const result = await routeService.listRoutes(query);
      sendSuccess(res, req, 200, result.items, { pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getRoute(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const routeId = validateUuidParam(req.params.id, 'id');
      const route = await routeService.getRouteById(routeId);
      sendSuccess(res, req, 200, route);
    } catch (err) {
      next(err);
    }
  }

  async function updateRoute(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const routeId = validateUuidParam(req.params.id, 'id');
      const patch = validateRoutePatch(req.body);
      const route = await routeService.updateRoute({
        routeId,
        patch,
        actorId: req.actor.id,
        requestId: req.context ? req.context.requestId : null
      });
      sendSuccess(res, req, 200, route);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    createRoute,
    listRoutes,
    getRoute,
    updateRoute
  });
}

module.exports = { createRouteController };
