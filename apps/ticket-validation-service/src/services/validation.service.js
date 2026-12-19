const { AppError } = require('@travel-booking/shared-utils');

function createValidationService({ downstreamClients }) {
  async function verifyOperatorAssigned({ scheduleId, actor, context }) {
    const ctx = await downstreamClients.getCheckinContext({
      scheduleId,
      operatorId: actor.id,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (!ctx || ctx.assigned !== true) {
      throw new AppError({
        code: 'FORBIDDEN',
        message: 'Operator tidak ditugaskan pada jadwal ini.',
        statusCode: 403,
        retryable: false
      });
    }
    return ctx;
  }

  async function validateTicket({ scheduleId, qrCode, actor, context }) {
    await verifyOperatorAssigned({ scheduleId, actor, context });
    return downstreamClients.resolveTicket({
      scheduleId,
      qrCode,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
  }

  async function checkinTicket({ operationId, scheduleId, qrCode, actor, context }) {
    await verifyOperatorAssigned({ scheduleId, actor, context });
    return downstreamClients.checkinTicket({
      operationId,
      scheduleId,
      qrCode,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
  }

  return Object.freeze({
    validateTicket,
    checkinTicket
  });
}

module.exports = { createValidationService };
