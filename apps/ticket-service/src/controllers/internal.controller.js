const { sendSuccess } = require('@travel-booking/shared-utils');
const {
  assertUuidV4,
  validateIssueCommand,
  validateBookingIdQuery,
  validateScanInput,
  validateCheckinCommand,
  validateManifestQuery,
  validateMetricsQuery
} = require('../validators/ticket.validator');

function createInternalTicketController({ issuanceService, checkinService, projectionService }) {
  async function issueTickets(req, res, next) {
    try {
      const command = validateIssueCommand(req.body);
      const result = await issuanceService.issueTickets({
        command,
        context: req.context
      });
      sendSuccess(res, req, result.statusCode, result.receipt);
    } catch (err) {
      next(err);
    }
  }

  async function getIssuanceReceipt(req, res, next) {
    try {
      const operationId = assertUuidV4(req.params.operation_id, 'operation_id');
      const bookingId = validateBookingIdQuery(req.query);
      const data = await issuanceService.getIssuanceReceipt({ operationId, bookingId });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function resolveTicket(req, res, next) {
    try {
      const input = validateScanInput(req.body);
      const data = await checkinService.resolveTicketForValidation({
        input,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function checkinTicket(req, res, next) {
    try {
      const command = validateCheckinCommand(req.body);
      const data = await checkinService.checkinTicket({
        command,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function getBookingProjection(req, res, next) {
    try {
      const bookingId = assertUuidV4(req.params.booking_id, 'booking_id');
      const data = await projectionService.getBookingTicketsProjection({
        bookingId,
        actor: req.actor,
        context: req.context
      });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  async function getScheduleManifest(req, res, next) {
    try {
      const scheduleId = assertUuidV4(req.params.schedule_id, 'schedule_id');
      const pagination = validateManifestQuery(req.query);
      const data = await projectionService.getScheduleManifest({
        scheduleId,
        actor: req.actor,
        pagination,
        context: req.context
      });
      sendSuccess(res, req, 200, data.items, { pagination: data.pagination });
    } catch (err) {
      next(err);
    }
  }

  async function getMetrics(req, res, next) {
    try {
      const { startUtc, endUtc } = validateMetricsQuery(req.query);
      const data = await projectionService.getMetrics({ startUtc, endUtc });
      sendSuccess(res, req, 200, data);
    } catch (err) {
      next(err);
    }
  }

  return Object.freeze({
    issueTickets,
    getIssuanceReceipt,
    resolveTicket,
    checkinTicket,
    getBookingProjection,
    getScheduleManifest,
    getMetrics
  });
}

module.exports = { createInternalTicketController };
