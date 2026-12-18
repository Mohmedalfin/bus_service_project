const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const routeRepo = require('../repositories/route.repository');
const scheduleRepo = require('../repositories/schedule.repository');
const auditRepo = require('../repositories/audit.repository');
const { mysqlUtcToEpochMicros, withDeadlockRetry } = require('../utils/time');

function createScheduleService({ db, bookingCutoffSeconds = 900 }) {
  async function createDraftSchedule({ input, actorId, requestId }) {
    const scheduleId = crypto.randomUUID();
    return withDeadlockRetry(() =>
      db.withTransaction(async (conn) => {
        // Lock order: fleet -> route -> schedule
        const fleet = await fleetRepo.findByIdForUpdate(conn, input.fleetId);
        if (!fleet) {
          throw new AppError({
            code: 'NOT_FOUND',
            message: 'Armada tidak ditemukan.',
            statusCode: 404,
            retryable: false
          });
        }
        if (fleet.status !== 'ACTIVE') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Armada tidak aktif.',
            statusCode: 409,
            retryable: false
          });
        }

        const route = await routeRepo.findByIdForUpdate(conn, input.routeId);
        if (!route) {
          throw new AppError({
            code: 'NOT_FOUND',
            message: 'Rute tidak ditemukan.',
            statusCode: 404,
            retryable: false
          });
        }
        if (route.status !== 'ACTIVE') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Rute tidak aktif.',
            statusCode: 409,
            retryable: false
          });
        }

        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        if (mysqlUtcToEpochMicros(input.departureAt) <= mysqlUtcToEpochMicros(nowUtc)) {
          throw new AppError({
            code: 'VALIDATION_FAILED',
            message: 'Waktu keberangkatan harus di masa depan.',
            statusCode: 422,
            retryable: false,
            details: [{ field: 'departure_at', reason: 'DEPARTURE_IN_PAST' }]
          });
        }

        const seatMap = await fleetRepo.listSeatsByFleetIds(conn, [fleet.id]);
        const fleetSeats = seatMap.get(fleet.id) || [];
        if (fleetSeats.length !== Number(fleet.capacity)) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Layout kursi armada tidak lengkap sesuai kapasitas.',
            statusCode: 409,
            retryable: false
          });
        }

        const overlaps = await scheduleRepo.hasFleetOverlap(conn, {
          fleetId: fleet.id,
          departureAt: input.departureAt,
          arrivalAt: input.arrivalAt
        });
        if (overlaps) {
          throw new AppError({
            code: 'FLEET_SCHEDULE_OVERLAP',
            message: 'Armada sudah terjadwal pada rentang waktu yang tumpang tindih.',
            statusCode: 409,
            retryable: false
          });
        }

        const schedule = await scheduleRepo.insertSchedule(conn, {
          id: scheduleId,
          route,
          fleet,
          departureAt: input.departureAt,
          arrivalAt: input.arrivalAt,
          unitPrice: input.unitPrice,
          nowUtc
        });

        const insertedCount = await scheduleRepo.insertScheduleSeatsFromLayout(conn, {
          scheduleId,
          fleetSeats,
          nowUtc
        });
        if (insertedCount !== Number(fleet.capacity)) {
          throw new AppError({
            code: 'INTEGRITY_VIOLATION',
            message: 'Jumlah kursi inventaris jadwal tidak sesuai kapasitas armada.',
            statusCode: 500,
            retryable: false
          });
        }

        await auditRepo.insertAuditEvent(conn, {
          action: 'SCHEDULE_CREATED',
          resourceType: 'SCHEDULE',
          resourceId: scheduleId,
          actorUserId: actorId,
          requestId,
          details: { route_id: route.id, fleet_id: fleet.id, unit_price: input.unitPrice },
          createdAt: nowUtc
        });

        return scheduleRepo.toAdminScheduleDto(schedule, {
          availableSeats: insertedCount,
          nowUtc,
          cutoffSeconds: bookingCutoffSeconds
        });
      })
    );
  }

  async function listSchedules({ page, limit, offset, status, routeId, fleetId, fromUtc, toUtc }) {
    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const rows = await scheduleRepo.listAdminSchedules(conn, {
        status,
        routeId,
        fleetId,
        fromUtc,
        toUtc,
        limit,
        offset
      });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const availMap = await scheduleRepo.countAvailableSeatsByScheduleIds(conn, sliced.map((r) => r.id));
      return {
        items: sliced.map((row) =>
          scheduleRepo.toAdminScheduleDto(row, {
            availableSeats: availMap.get(row.id) || 0,
            nowUtc,
            cutoffSeconds: bookingCutoffSeconds
          })
        ),
        pagination: { page, limit, has_more: hasMore }
      };
    });
  }

  async function getScheduleById(scheduleId) {
    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const row = await scheduleRepo.findById(conn, scheduleId);
      if (!row) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const counts = await scheduleRepo.countScheduleSeats(conn, scheduleId);
      return scheduleRepo.toAdminScheduleDto(row, {
        availableSeats: counts.availableSeats,
        nowUtc,
        cutoffSeconds: bookingCutoffSeconds
      });
    });
  }

  async function updateDraftSchedule({ scheduleId, patch, actorId, requestId }) {
    // Restart transaction cleanly if master references changed before acquiring sorted locks.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const preRead = await db.withConnection((conn) => scheduleRepo.findById(conn, scheduleId));
      if (!preRead) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Jadwal tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      if (preRead.status !== 'DRAFT') {
        throw new AppError({
          code: 'SCHEDULE_IMMUTABLE',
          message: 'Jadwal yang sudah dipublikasikan atau ditutup tidak dapat diubah.',
          statusCode: 409,
          retryable: false
        });
      }

      const fleetIdsToLock = [preRead.fleet_id];
      if (patch.fleetId && patch.fleetId !== preRead.fleet_id) {
        fleetIdsToLock.push(patch.fleetId);
      }
      const routeIdsToLock = [preRead.route_id];
      if (patch.routeId && patch.routeId !== preRead.route_id) {
        routeIdsToLock.push(patch.routeId);
      }

      const result = await withDeadlockRetry(() =>
        db.withTransaction(async (conn) => {
          // Strict PRD-04 lock order: sorted fleets -> sorted routes -> schedule
          const lockedFleets = await fleetRepo.findByIdsForUpdate(conn, fleetIdsToLock);
          const lockedRoutes = await routeRepo.findByIdsForUpdate(conn, routeIdsToLock);
          const current = await scheduleRepo.findByIdForUpdate(conn, scheduleId);

          if (!current) {
            throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
          }
          if (current.status !== 'DRAFT') {
            throw new AppError({
              code: 'SCHEDULE_IMMUTABLE',
              message: 'Jadwal yang sudah dipublikasikan atau ditutup tidak dapat diubah.',
              statusCode: 409,
              retryable: false
            });
          }
          if (current.fleet_id !== preRead.fleet_id || current.route_id !== preRead.route_id) {
            return { retryLockOrder: true };
          }

          const hasHistory = await scheduleRepo.hasReservationHistoryForSchedule(conn, scheduleId);
          if (hasHistory) {
            throw new AppError({
              code: 'INVALID_STATE',
              message: 'Jadwal dengan riwayat reservasi tidak dapat dimodifikasi.',
              statusCode: 409,
              retryable: false
            });
          }

          const targetFleetId = patch.fleetId || current.fleet_id;
          const targetRouteId = patch.routeId || current.route_id;
          const fleet = lockedFleets.get(targetFleetId);
          const route = lockedRoutes.get(targetRouteId);
          if (!fleet) {
            throw new AppError({ code: 'NOT_FOUND', message: 'Armada tidak ditemukan.', statusCode: 404, retryable: false });
          }
          if (fleet.status !== 'ACTIVE') {
            throw new AppError({ code: 'INVALID_STATE', message: 'Armada tidak aktif.', statusCode: 409, retryable: false });
          }
          if (!route) {
            throw new AppError({ code: 'NOT_FOUND', message: 'Rute tidak ditemukan.', statusCode: 404, retryable: false });
          }
          if (route.status !== 'ACTIVE') {
            throw new AppError({ code: 'INVALID_STATE', message: 'Rute tidak aktif.', statusCode: 409, retryable: false });
          }

          const nextDeparture = patch.departureAt || current.departure_at;
          const nextArrival = patch.arrivalAt || current.arrival_at;
          const nextPrice = patch.unitPrice !== undefined ? patch.unitPrice : Number(current.unit_price);

          if (mysqlUtcToEpochMicros(nextArrival) <= mysqlUtcToEpochMicros(nextDeparture)) {
            throw new AppError({
              code: 'VALIDATION_FAILED',
              message: 'Waktu tiba harus setelah waktu keberangkatan.',
              statusCode: 422,
              retryable: false,
              details: [{ field: 'arrival_at', reason: 'ARRIVAL_BEFORE_DEPARTURE' }]
            });
          }

          const nowUtc = await fleetRepo.getDbUtcNow(conn);
          if (mysqlUtcToEpochMicros(nextDeparture) <= mysqlUtcToEpochMicros(nowUtc)) {
            throw new AppError({
              code: 'VALIDATION_FAILED',
              message: 'Waktu keberangkatan harus di masa depan.',
              statusCode: 422,
              retryable: false,
              details: [{ field: 'departure_at', reason: 'DEPARTURE_IN_PAST' }]
            });
          }

          const overlaps = await scheduleRepo.hasFleetOverlap(conn, {
            fleetId: fleet.id,
            departureAt: nextDeparture,
            arrivalAt: nextArrival,
            excludeScheduleId: scheduleId
          });
          if (overlaps) {
            throw new AppError({
              code: 'FLEET_SCHEDULE_OVERLAP',
              message: 'Armada sudah terjadwal pada rentang waktu yang tumpang tindih.',
              statusCode: 409,
              retryable: false
            });
          }

          const updated = await scheduleRepo.updateDraftSchedule(conn, {
            id: scheduleId,
            route,
            fleet,
            departureAt: nextDeparture,
            arrivalAt: nextArrival,
            unitPrice: nextPrice,
            nowUtc
          });

          let availableSeats;
          if (patch.fleetId && patch.fleetId !== current.fleet_id) {
            const seatMap = await fleetRepo.listSeatsByFleetIds(conn, [fleet.id]);
            const fleetSeats = seatMap.get(fleet.id) || [];
            if (fleetSeats.length !== Number(fleet.capacity)) {
              throw new AppError({
                code: 'INVALID_STATE',
                message: 'Layout kursi armada baru tidak lengkap.',
                statusCode: 409,
                retryable: false
              });
            }
            await scheduleRepo.deleteScheduleSeats(conn, scheduleId);
            const rebuilt = await scheduleRepo.insertScheduleSeatsFromLayout(conn, {
              scheduleId,
              fleetSeats,
              nowUtc
            });
            if (rebuilt !== Number(fleet.capacity)) {
              throw new AppError({
                code: 'INTEGRITY_VIOLATION',
                message: 'Rebuild inventaris kursi jadwal tidak konsisten.',
                statusCode: 500,
                retryable: false
              });
            }
            availableSeats = rebuilt;
          } else {
            const counts = await scheduleRepo.countScheduleSeats(conn, scheduleId);
            availableSeats = counts.availableSeats;
          }

          await auditRepo.insertAuditEvent(conn, {
            action: 'SCHEDULE_UPDATED',
            resourceType: 'SCHEDULE',
            resourceId: scheduleId,
            actorUserId: actorId,
            requestId,
            details: { fleet_id: fleet.id, route_id: route.id, unit_price: nextPrice },
            createdAt: nowUtc
          });

          return {
            retryLockOrder: false,
            dto: scheduleRepo.toAdminScheduleDto(updated, {
              availableSeats,
              nowUtc,
              cutoffSeconds: bookingCutoffSeconds
            })
          };
        })
      );

      if (!result.retryLockOrder) {
        return result.dto;
      }
    }

    throw new AppError({
      code: 'CONFLICT',
      message: 'Jadwal mengalami perubahan konkuren. Silakan coba lagi.',
      statusCode: 409,
      retryable: true
    });
  }

  async function publishSchedule({ scheduleId, actorId, requestId }) {
    const preRead = await db.withConnection((conn) => scheduleRepo.findById(conn, scheduleId));
    if (!preRead) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
    }

    return withDeadlockRetry(() =>
      db.withTransaction(async (conn) => {
        const fleet = await fleetRepo.findByIdForUpdate(conn, preRead.fleet_id);
        const route = await routeRepo.findByIdForUpdate(conn, preRead.route_id);
        const current = await scheduleRepo.findByIdForUpdate(conn, scheduleId);
        if (!current) {
          throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
        }

        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const counts = await scheduleRepo.countScheduleSeats(conn, scheduleId);

        // Idempotent replay when already PUBLISHED.
        if (current.status === 'PUBLISHED') {
          return scheduleRepo.toAdminScheduleDto(current, {
            availableSeats: counts.availableSeats,
            nowUtc,
            cutoffSeconds: bookingCutoffSeconds
          });
        }

        if (current.status !== 'DRAFT') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Hanya jadwal DRAFT yang dapat dipublikasikan.',
            statusCode: 409,
            retryable: false
          });
        }

        if (!fleet || fleet.status !== 'ACTIVE' || !route || route.status !== 'ACTIVE') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Armada dan rute harus berstatus ACTIVE untuk publikasi jadwal.',
            statusCode: 409,
            retryable: false
          });
        }

        if (counts.totalSeats !== Number(current.capacity) || counts.availableSeats !== Number(current.capacity)) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Inventaris kursi jadwal tidak lengkap atau tidak konsisten.',
            statusCode: 409,
            retryable: false
          });
        }

        const nowMicros = mysqlUtcToEpochMicros(nowUtc);
        const depMicros = mysqlUtcToEpochMicros(current.departure_at);
        if (nowMicros >= depMicros - BigInt(bookingCutoffSeconds) * 1_000_000n) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Jadwal sudah melewati batas cutoff pemesanan untuk dipublikasikan.',
            statusCode: 409,
            retryable: false
          });
        }

        const overlaps = await scheduleRepo.hasFleetOverlap(conn, {
          fleetId: current.fleet_id,
          departureAt: current.departure_at,
          arrivalAt: current.arrival_at,
          excludeScheduleId: scheduleId
        });
        if (overlaps) {
          throw new AppError({
            code: 'FLEET_SCHEDULE_OVERLAP',
            message: 'Armada bentrok dengan jadwal lain.',
            statusCode: 409,
            retryable: false
          });
        }

        const changed = await scheduleRepo.markPublished(conn, { id: scheduleId, nowUtc });
        if (!changed) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Status jadwal berubah saat publikasi.',
            statusCode: 409,
            retryable: false
          });
        }

        await auditRepo.insertAuditEvent(conn, {
          action: 'SCHEDULE_PUBLISHED',
          resourceType: 'SCHEDULE',
          resourceId: scheduleId,
          actorUserId: actorId,
          requestId,
          details: { capacity: Number(current.capacity) },
          createdAt: nowUtc
        });

        const updated = await scheduleRepo.findById(conn, scheduleId);
        return scheduleRepo.toAdminScheduleDto(updated, {
          availableSeats: counts.availableSeats,
          nowUtc,
          cutoffSeconds: bookingCutoffSeconds
        });
      })
    );
  }

  async function cancelSchedule({ scheduleId, actorId, requestId }) {
    const preRead = await db.withConnection((conn) => scheduleRepo.findById(conn, scheduleId));
    if (!preRead) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
    }

    return withDeadlockRetry(() =>
      db.withTransaction(async (conn) => {
        await fleetRepo.findByIdForUpdate(conn, preRead.fleet_id);
        const current = await scheduleRepo.findByIdForUpdate(conn, scheduleId);
        if (!current) {
          throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
        }

        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const counts = await scheduleRepo.countScheduleSeats(conn, scheduleId);

        if (current.status === 'CANCELLED') {
          return scheduleRepo.toAdminScheduleDto(current, {
            availableSeats: counts.availableSeats,
            nowUtc,
            cutoffSeconds: bookingCutoffSeconds
          });
        }

        // RD-D09 conservative guard: deny PUBLISHED cancellation fail-closed until cross-domain proof is approved.
        if (current.status === 'PUBLISHED') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Pembatalan jadwal PUBLISHED diblokir (RD-D09) hingga kontrak bukti lintas domain disetujui.',
            statusCode: 409,
            retryable: false
          });
        }

        if (current.status !== 'DRAFT') {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Hanya jadwal DRAFT yang dapat dibatalkan.',
            statusCode: 409,
            retryable: false
          });
        }

        const hasHistory = await scheduleRepo.hasReservationHistoryForSchedule(conn, scheduleId);
        if (hasHistory || counts.heldSeats > 0 || counts.soldSeats > 0) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Jadwal memiliki riwayat reservasi atau kursi aktif.',
            statusCode: 409,
            retryable: false
          });
        }

        const changed = await scheduleRepo.markDraftCancelled(conn, { id: scheduleId, nowUtc });
        if (!changed) {
          throw new AppError({
            code: 'INVALID_STATE',
            message: 'Gagal membatalkan jadwal DRAFT.',
            statusCode: 409,
            retryable: false
          });
        }

        await auditRepo.insertAuditEvent(conn, {
          action: 'SCHEDULE_CANCELLED',
          resourceType: 'SCHEDULE',
          resourceId: scheduleId,
          actorUserId: actorId,
          requestId,
          details: { from_status: 'DRAFT', to_status: 'CANCELLED' },
          createdAt: nowUtc
        });

        const updated = await scheduleRepo.findById(conn, scheduleId);
        return scheduleRepo.toAdminScheduleDto(updated, {
          availableSeats: counts.availableSeats,
          nowUtc,
          cutoffSeconds: bookingCutoffSeconds
        });
      })
    );
  }

  return Object.freeze({
    createDraftSchedule,
    listSchedules,
    getScheduleById,
    updateDraftSchedule,
    publishSchedule,
    cancelSchedule
  });
}

module.exports = { createScheduleService };
