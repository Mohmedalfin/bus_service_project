const { sendSuccess } = require('@travel-booking/shared-utils');
const { uuid, validateQuery } = require('../validators/query.validator');

function createReadController({ service }) {
  return function handler(operation, queryKind, idParam = null) {
    return async (req, res, next) => {
      try {
        const query = validateQuery(req.query, queryKind);
        const id = idParam ? uuid(req.params[idParam]) : null;
        const input = { query, id, actor: req.actor, context: req.aggregationContext };
        const result = operation === 'trip' || operation === 'seats'
          ? await service.catalog({ ...input, operation }) : await service[operation](input);
        sendSuccess(res, req, 200, result.data, result.meta);
      } catch (error) { next(error); }
    };
  };
}
module.exports = { createReadController };
