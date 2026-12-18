const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const scheduleRepo = require('../repositories/schedule.repository');
const { addSecondsToMysqlUtc } = require('../utils/time');

function createProjectionService({ db, bookingCutoffSeconds = 900 }) {
  async function searchTrips({ originCity, destinationCity, startUtc, endUtc, vehicleType, page, limit, offset }) {
    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const minDepartureUtc = addSecondsToMysqlUtc(nowUtc, bookingCutoffSeconds);
      const rows = await scheduleRepo.searchPublishedTrips(conn, {
        originCity,
        destinationCity,
        startUtc,
        endUtc,
        minDepartureUtc,
        vehicleType,
        limit,
        offset
      });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const availMap = await scheduleRepo.countAvailableSeatsByScheduleIds(conn, sliced.map((r) => r.id));

      return {
        items: sliced.map((row) =>
          scheduleRepo.toTripDto(row, {
            availableSeats: availMap.get(row.id) || 0,
            nowUtc,
            cutoffSeconds: bookingCutoffSeconds
          })
        ),
        pagination: { page, limit, has_more: hasMore }
      };
    });
  }

  async function getTripDetail(scheduleId) {
    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const row = await scheduleRepo.findById(conn, scheduleId);
      if (!row || row.status === 'DRAFT') {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Perjalanan tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const counts = await scheduleRepo.countScheduleSeats(conn, scheduleId);
      return scheduleRepo.toTripDto(row, {
        availableSeats: counts.availableSeats,
        nowUtc,
        cutoffSeconds: bookingCutoffSeconds
      });
    });
  }

  async function getPublicSeatMap(scheduleId) {
    return db.withConnection(async (conn) => {
      const nowUtc = await fleetRepo.getDbUtcNow(conn);
      const row = await scheduleRepo.findById(conn, scheduleId);
      if (!row || row.status === 'DRAFT') {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Perjalanan tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      const seatRows = await scheduleRepo.listScheduleSeatsPublic(conn, scheduleId);
      const availableSeats = seatRows.filter((s) => s.status === 'AVAILABLE').length;
      return {
        schedule_id: row.id,
        status: row.status,
        capacity: Number(row.capacity),
        available_seats: availableSeats,
        bookable: scheduleRepo.computeBookable(row, availableSeats, nowUtc, bookingCutoffSeconds),
        seats: seatRows.map(scheduleRepo.toSeatPublicDto)
      };
    });
  }

  async function getMetrics({ startUtc, endUtc }) {
    return db.withConnection(async (conn) => {
      const metrics = await scheduleRepo.queryMetrics(conn, { startUtc, endUtc });
      return {
        start_utc: formatUtcTimestamp(startUtc),
        end_utc: formatUtcTimestamp(endUtc),
        ...metrics
      };
    });
  }

  return Object.freeze({
    searchTrips,
    getTripDetail,
    getPublicSeatMap,
    getMetrics
  });
}

module.exports = { createProjectionService };
