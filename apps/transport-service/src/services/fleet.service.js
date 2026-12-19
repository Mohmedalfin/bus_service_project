const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const auditRepo = require('../repositories/audit.repository');

function createFleetService({ db }) {
  async function createFleet({ input, actorId, requestId }) {
    const fleetId = crypto.randomUUID();
    try {
      return await db.withTransaction(async (conn) => {
        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const fleet = await fleetRepo.insertFleet(conn, {
          id: fleetId,
          fleetCode: input.fleetCode,
          name: input.name,
          vehicleType: input.vehicleType,
          capacity: input.capacity,
          status: 'ACTIVE',
          nowUtc
        });
        const seats = await fleetRepo.insertFleetSeats(conn, {
          fleetId,
          seats: input.seats,
          nowUtc
        });
        if (seats.length !== input.capacity) {
          throw new AppError({
            code: 'INTEGRITY_VIOLATION',
            message: 'Jumlah kursi armada yang tersimpan tidak konsisten.',
            statusCode: 500,
            retryable: false
          });
        }
        await auditRepo.insertAuditEvent(conn, {
          action: 'FLEET_CREATED',
          resourceType: 'FLEET',
          resourceId: fleetId,
          actorUserId: actorId,
          requestId,
          details: { fleet_code: input.fleetCode, vehicle_type: input.vehicleType, capacity: input.capacity },
          createdAt: nowUtc
        });
        return fleetRepo.toFleetDto(fleet, seats);
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        throw new AppError({
          code: 'CODE_CONFLICT',
          message: 'Kode armada sudah digunakan.',
          statusCode: 409,
          retryable: false
        });
      }
      throw err;
    }
  }

  async function listFleets({ page, limit, offset, status, vehicleType }) {
    return db.withConnection(async (conn) => {
      const rows = await fleetRepo.listFleets(conn, { status, vehicleType, limit, offset });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const seatMap = await fleetRepo.listSeatsByFleetIds(conn, sliced.map((r) => r.id));
      return {
        items: sliced.map((row) => fleetRepo.toFleetDto(row, seatMap.get(row.id) || [])),
        pagination: { page, limit, has_more: hasMore }
      };
    });
  }

  async function getFleetById(fleetId) {
    return db.withConnection(async (conn) => {
      const row = await fleetRepo.findById(conn, fleetId);
      if (!row) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Armada tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const seatMap = await fleetRepo.listSeatsByFleetIds(conn, [fleetId]);
      return fleetRepo.toFleetDto(row, seatMap.get(fleetId) || []);
    });
  }

  async function updateFleet({ fleetId, patch, actorId, requestId }) {
    return db.withTransaction(async (conn) => {
      const current = await fleetRepo.findByIdForUpdate(conn, fleetId);
      if (!current) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Armada tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      const nextName = patch.name !== undefined ? patch.name : current.name;
      const nextStatus = patch.status !== undefined ? patch.status : current.status;
      const changed = [];
      if (nextName !== current.name) {
        changed.push('name');
      }
      if (nextStatus !== current.status) {
        changed.push('status');
      }

      const seatMap = await fleetRepo.listSeatsByFleetIds(conn, [fleetId]);
      if (changed.length === 0) {
        return fleetRepo.toFleetDto(current, seatMap.get(fleetId) || []);
      }

      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const updated = await fleetRepo.updateFleetMeta(conn, {
        id: fleetId,
        name: nextName,
        status: nextStatus,
        nowUtc
      });

      await auditRepo.insertAuditEvent(conn, {
        action: 'FLEET_UPDATED',
        resourceType: 'FLEET',
        resourceId: fleetId,
        actorUserId: actorId,
        requestId,
        details: { changed_fields: changed, status: nextStatus },
        createdAt: nowUtc
      });

      return fleetRepo.toFleetDto(updated, seatMap.get(fleetId) || []);
    });
  }

  async function replaceFleetLayout({ fleetId, layout, actorId, requestId }) {
    return db.withTransaction(async (conn) => {
      const current = await fleetRepo.findByIdForUpdate(conn, fleetId);
      if (!current) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Armada tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const { fleet, seats } = await fleetRepo.replaceFleetLayout(conn, {
        fleetId,
        capacity: layout.capacity,
        seats: layout.seats,
        nowUtc
      });
      if (seats.length !== layout.capacity) {
        throw new AppError({
          code: 'INTEGRITY_VIOLATION',
          message: 'Jumlah kursi layout armada tidak konsisten.',
          statusCode: 500,
          retryable: false
        });
      }

      await auditRepo.insertAuditEvent(conn, {
        action: 'FLEET_LAYOUT_REPLACED',
        resourceType: 'FLEET',
        resourceId: fleetId,
        actorUserId: actorId,
        requestId,
        details: { previous_capacity: Number(current.capacity), new_capacity: layout.capacity },
        createdAt: nowUtc
      });

      return fleetRepo.toFleetDto(fleet, seats);
    });
  }

  return Object.freeze({
    createFleet,
    listFleets,
    getFleetById,
    updateFleet,
    replaceFleetLayout
  });
}

module.exports = { createFleetService };
