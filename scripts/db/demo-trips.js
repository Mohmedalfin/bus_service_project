const crypto = require('node:crypto');
const { createOwnerPool } = require('../../packages/shared-utils');
const { loadConfig } = require('../../apps/transport-service/src/config/env');
const { createScheduleService } = require('../../apps/transport-service/src/services/schedule.service');
const { SEED_ADMIN_ID } = require('../../apps/transport-service/seeds/foundation.seed');

// Local demo data only; reuse domain transactions, inventory creation and publish checks.
async function main() {
  const config = loadConfig();
  if (config.dbConfig.database !== 'transport_db' || process.env.NODE_ENV === 'production') {
    throw new Error('Demo trips require the local development transport_db.');
  }
  const db = createOwnerPool(config.dbConfig);
  try {
    const service = createScheduleService({ db, bookingCutoffSeconds: config.bookingCutoffSeconds });
    const masters = await db.withConnection(async (conn) => {
      const [routes] = await conn.execute('SELECT id, route_code FROM routes WHERE status = ?', ['ACTIVE']);
      const [fleets] = await conn.execute('SELECT id, fleet_code FROM fleets WHERE status = ?', ['ACTIVE']);
      const [clock] = await conn.query("SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR), '%Y-%m-%d') AS today");
      return { routes, fleets, today: clock[0].today };
    });
    const plans = [
      { route: 'SBY-JKT', fleet: 'BUS-001', hour: 17, duration: 11, price: 350000 },
      { route: 'JKT-SBY', fleet: 'BUS-001', hour: 5, duration: 11, price: 350000 },
      { route: 'YOG-BDG', fleet: 'TRAVEL-001', hour: 7, duration: 8, price: 250000 }
    ].map((plan) => {
      const route = masters.routes.find((row) => row.route_code === plan.route);
      const fleet = masters.fleets.find((row) => row.fleet_code === plan.fleet);
      if (!route || !fleet) {
        throw new Error(`Active demo route/fleet missing: ${plan.route}/${plan.fleet}`);
      }
      return { ...plan, routeId: route.id, fleetId: fleet.id };
    });
    const result = [];
    for (let day = 1; day <= 7; day += 1) {
      for (const plan of plans) {
        const departure = new Date(`${masters.today}T00:00:00+07:00`);
        departure.setTime(departure.getTime() + (day * 24 + plan.hour) * 3600000);
        const mysqlUtc = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
        const input = {
          routeId: plan.routeId, fleetId: plan.fleetId, unitPrice: plan.price,
          departureAt: mysqlUtc(departure),
          arrivalAt: mysqlUtc(new Date(departure.getTime() + plan.duration * 3600000))
        };
        const existing = await db.withConnection(async (conn) => {
          const [rows] = await conn.execute(
            'SELECT id, status, unit_price, arrival_at FROM schedules WHERE route_id = ? AND fleet_id = ? AND departure_at = ? AND status <> ?',
            [input.routeId, input.fleetId, input.departureAt, 'CANCELLED']
          );
          return rows[0];
        });
        if (existing && (Number(existing.unit_price) !== plan.price || existing.arrival_at.slice(0, 19) !== input.arrivalAt)) {
          throw new Error(`Existing schedule differs; left unchanged: ${existing.id}`);
        }
        const context = { actorId: SEED_ADMIN_ID, requestId: crypto.randomUUID() };
        const schedule = existing || await service.createDraftSchedule({ input, ...context });
        const scheduleId = existing ? existing.id : schedule.schedule_id;
        const published = schedule.status === 'DRAFT'
          ? await service.publishSchedule({ scheduleId, ...context })
          : await service.getScheduleById(scheduleId);
        if (!published.bookable) {
          throw new Error(`Schedule is not bookable: ${scheduleId}`);
        }
        result.push({ route: plan.route, departure_at: published.departure_at,
          schedule_id: scheduleId, available_seats: published.available_seats, existing: Boolean(existing) });
      }
    }
    process.stdout.write(`${JSON.stringify({ schedules: result.length, trips: result }, null, 2)}\n`);
  } finally {
    await db.closeDatabase();
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Demo trips failed: ${error.code || error.name}: ${error.message}\n`);
    process.exitCode = 1;
  });
}
