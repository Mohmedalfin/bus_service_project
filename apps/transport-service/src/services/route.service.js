const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const routeRepo = require('../repositories/route.repository');
const auditRepo = require('../repositories/audit.repository');

function createRouteService({ db }) {
  async function createRoute({ input, actorId, requestId }) {
    const routeId = crypto.randomUUID();
    try {
      return await db.withTransaction(async (conn) => {
        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const route = await routeRepo.insertRoute(conn, {
          id: routeId,
          routeCode: input.routeCode,
          originCity: input.originCity,
          destinationCity: input.destinationCity,
          boardingPoint: input.boardingPoint,
          droppingPoint: input.droppingPoint,
          status: 'ACTIVE',
          nowUtc
        });

        await auditRepo.insertAuditEvent(conn, {
          action: 'ROUTE_CREATED',
          resourceType: 'ROUTE',
          resourceId: routeId,
          actorUserId: actorId,
          requestId,
          details: { route_code: input.routeCode },
          createdAt: nowUtc
        });

        return routeRepo.toRouteDto(route);
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        throw new AppError({
          code: 'CODE_CONFLICT',
          message: 'Kode rute sudah digunakan.',
          statusCode: 409,
          retryable: false
        });
      }
      throw err;
    }
  }

  async function listRoutes({ page, limit, offset, status, originCity, destinationCity }) {
    return db.withConnection(async (conn) => {
      const rows = await routeRepo.listRoutes(conn, {
        status,
        originCity,
        destinationCity,
        limit,
        offset
      });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      return {
        items: sliced.map(routeRepo.toRouteDto),
        pagination: { page, limit, has_more: hasMore }
      };
    });
  }

  async function getRouteById(routeId) {
    return db.withConnection(async (conn) => {
      const row = await routeRepo.findById(conn, routeId);
      if (!row) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Rute tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      return routeRepo.toRouteDto(row);
    });
  }

  async function updateRoute({ routeId, patch, actorId, requestId }) {
    return db.withTransaction(async (conn) => {
      const current = await routeRepo.findByIdForUpdate(conn, routeId);
      if (!current) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Rute tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      const nextOrigin = patch.originCity !== undefined ? patch.originCity : current.origin_city;
      const nextDest = patch.destinationCity !== undefined ? patch.destinationCity : current.destination_city;
      const nextBoarding = patch.boardingPoint !== undefined ? patch.boardingPoint : current.boarding_point;
      const nextDropping = patch.droppingPoint !== undefined ? patch.droppingPoint : current.dropping_point;
      const nextStatus = patch.status !== undefined ? patch.status : current.status;

      if (nextOrigin.trim().toLowerCase() === nextDest.trim().toLowerCase()) {
        throw new AppError({
          code: 'VALIDATION_FAILED',
          message: 'Kota asal dan kota tujuan tidak boleh sama.',
          statusCode: 422,
          retryable: false,
          details: [{ field: 'destination_city', reason: 'SAME_ORIGIN_DESTINATION' }]
        });
      }

      const changed = [];
      if (nextOrigin !== current.origin_city) {
        changed.push('origin_city');
      }
      if (nextDest !== current.destination_city) {
        changed.push('destination_city');
      }
      if (nextBoarding !== current.boarding_point) {
        changed.push('boarding_point');
      }
      if (nextDropping !== current.dropping_point) {
        changed.push('dropping_point');
      }
      if (nextStatus !== current.status) {
        changed.push('status');
      }

      if (changed.length === 0) {
        return routeRepo.toRouteDto(current);
      }

      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const updated = await routeRepo.updateRoute(conn, {
        id: routeId,
        originCity: nextOrigin,
        destinationCity: nextDest,
        boardingPoint: nextBoarding,
        droppingPoint: nextDropping,
        status: nextStatus,
        nowUtc
      });

      await auditRepo.insertAuditEvent(conn, {
        action: 'ROUTE_UPDATED',
        resourceType: 'ROUTE',
        resourceId: routeId,
        actorUserId: actorId,
        requestId,
        details: { changed_fields: changed, status: nextStatus },
        createdAt: nowUtc
      });

      return routeRepo.toRouteDto(updated);
    });
  }

  return Object.freeze({
    createRoute,
    listRoutes,
    getRouteById,
    updateRoute
  });
}

module.exports = { createRouteService };
