const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const scheduleRepo = require('../repositories/schedule.repository');
const assignmentRepo = require('../repositories/assignment.repository');
const auditRepo = require('../repositories/audit.repository');
const { mysqlUtcToEpochMicros } = require('../utils/time');

function createAssignmentService({ db, userClient, checkinWindowSeconds = 3600 }) {
  async function listActiveAssignments({ scheduleId, page, limit, offset }) {
    return db.withConnection(async (conn) => {
      const schedule = await scheduleRepo.findById(conn, scheduleId);
      if (!schedule) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const rows = await assignmentRepo.listActiveBySchedule(conn, { scheduleId, limit, offset });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      return {
        items: sliced.map(assignmentRepo.toAssignmentDto),
        pagination: { page, limit, has_more: hasMore }
      };
    });
  }

  async function listOwnSchedules({ operatorId, fromUtc, toUtc, page, limit, offset }) {
    const rows = await db.withConnection((conn) => assignmentRepo.listSchedulesByOperator(conn, { operatorId, fromUtc, toUtc, limit, offset }));
    return {
      items: rows.slice(0, limit).map(assignmentRepo.toOperatorScheduleDto),
      pagination: { page, limit, has_more: rows.length > limit }
    };
  }

  async function assignOperator({ scheduleId, operatorId, actor, context }) {
    // Verify target operator is ACTIVE OPERATOR via User Service INT-03 OUTSIDE SQL transaction.
    const targetIdentity = await userClient.lookupIdentity({
      targetUserId: operatorId,
      accessToken: actor.accessToken,
      actorClaims: actor.claims,
      context
    });
    if (targetIdentity.role !== 'OPERATOR') {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Target operator tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }
    if (targetIdentity.status !== 'ACTIVE') {
      throw new AppError({
        code: 'INVALID_STATE',
        message: 'Operator tidak aktif dan tidak dapat ditugaskan.',
        statusCode: 409,
        retryable: false
      });
    }

    return db.withTransaction(async (conn) => {
      const schedule = await scheduleRepo.findByIdForUpdate(conn, scheduleId);
      if (!schedule) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      if (
        (schedule.status !== 'DRAFT' && schedule.status !== 'PUBLISHED') ||
        mysqlUtcToEpochMicros(nowUtc) >= mysqlUtcToEpochMicros(schedule.departure_at)
      ) {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Penugasan operator hanya diizinkan pada jadwal DRAFT/PUBLISHED sebelum keberangkatan.',
          statusCode: 409,
          retryable: false
        });
      }

      const existing = await assignmentRepo.findPairForUpdate(conn, { scheduleId, operatorId });
      if (existing && existing.revoked_at === null) {
        return assignmentRepo.toAssignmentDto(existing);
      }

      const saved = existing
        ? await assignmentRepo.reactivateAssignment(conn, {
            scheduleId,
            operatorId,
            assignedBy: actor.id,
            nowUtc
          })
        : await assignmentRepo.insertAssignment(conn, {
            scheduleId,
            operatorId,
            assignedBy: actor.id,
            nowUtc
          });

      await auditRepo.insertAuditEvent(conn, {
        action: 'OPERATOR_ASSIGNED',
        resourceType: 'OPERATOR_ASSIGNMENT',
        resourceId: scheduleId,
        actorUserId: actor.id,
        requestId: context ? context.requestId : null,
        details: { operator_id: operatorId, reactivated: Boolean(existing) },
        createdAt: nowUtc
      });

      return assignmentRepo.toAssignmentDto(saved);
    });
  }

  async function revokeOperator({ scheduleId, operatorId, actorId, requestId }) {
    return db.withTransaction(async (conn) => {
      const schedule = await scheduleRepo.findByIdForUpdate(conn, scheduleId);
      if (!schedule) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      const existing = await assignmentRepo.findPairForUpdate(conn, { scheduleId, operatorId });
      if (!existing || existing.revoked_at !== null) {
        return {
          schedule_id: scheduleId,
          operator_id: operatorId,
          assigned: false,
          revoked_at: existing && existing.revoked_at ? formatUtcTimestamp(existing.revoked_at) : null
        };
      }

      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const revoked = await assignmentRepo.revokeAssignment(conn, { scheduleId, operatorId, nowUtc });

      await auditRepo.insertAuditEvent(conn, {
        action: 'OPERATOR_REVOKED',
        resourceType: 'OPERATOR_ASSIGNMENT',
        resourceId: scheduleId,
        actorUserId: actorId,
        requestId,
        details: { operator_id: operatorId },
        createdAt: nowUtc
      });

      return {
        schedule_id: revoked.schedule_id,
        operator_id: revoked.operator_id,
        assigned: false,
        revoked_at: formatUtcTimestamp(revoked.revoked_at)
      };
    });
  }

  async function getAssignmentEvidence({ scheduleId, operatorId, actor }) {
    if (actor.id !== operatorId) {
      throw new AppError({
        code: 'FORBIDDEN',
        message: 'Operator hanya boleh memeriksa penugasan miliknya sendiri.',
        statusCode: 403,
        retryable: false
      });
    }

    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const schedule = await scheduleRepo.findById(conn, scheduleId);
      if (!schedule) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const pair = await assignmentRepo.findPair(conn, { scheduleId, operatorId });
      return {
        schedule_id: schedule.id,
        operator_id: operatorId,
        assigned: Boolean(pair && pair.revoked_at === null),
        checked_at: formatUtcTimestamp(nowUtc),
        departure_at: formatUtcTimestamp(schedule.departure_at),
        schedule_status: schedule.status
      };
    });
  }

  async function getCheckinContext({ scheduleId, operatorId, actor }) {
    const evidence = await getAssignmentEvidence({ scheduleId, operatorId, actor });
    return db.withConnection(async (conn) => {
      const schedule = await scheduleRepo.findById(conn, scheduleId);
      return {
        ...evidence,
        arrival_at: formatUtcTimestamp(schedule.arrival_at),
        origin_city: schedule.origin_city,
        destination_city: schedule.destination_city,
        boarding_point: schedule.boarding_point,
        dropping_point: schedule.dropping_point,
        fleet_code: schedule.fleet_code,
        checkin_window_seconds: checkinWindowSeconds
      };
    });
  }

  return Object.freeze({
    listActiveAssignments,
    listOwnSchedules,
    assignOperator,
    revokeOperator,
    getAssignmentEvidence,
    getCheckinContext
  });
}

module.exports = { createAssignmentService };
