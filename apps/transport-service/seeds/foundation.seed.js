const DEFAULT_SEED_BASE_AT = '2026-12-20 00:00:00.000000';

// Deterministic cross-domain fixture references (no cross-schema SQL).
const SEED_ADMIN_ID = '10000000-0000-4000-8000-000000000001';
const SEED_ASSIGNED_OPERATOR_ID = '10000000-0000-4000-8000-000000000004';

function buildSeatList(prefix, count, baseHexPrefix) {
  const seats = [];
  for (let i = 1; i <= count; i += 1) {
    const label = `${prefix}${String(i).padStart(2, '0')}`;
    const suffix = String(i).padStart(12, '0');
    seats.push({
      id: `${baseHexPrefix}-${suffix}`,
      seatLabel: label,
      sortOrder: i
    });
  }
  return seats;
}

const FLEET_FIXTURES = Object.freeze([
  Object.freeze({
    id: '20000000-0000-4000-8000-000000000001',
    fleetCode: 'BUS-001',
    name: 'Executive Bus 01',
    vehicleType: 'BUS',
    capacity: 30,
    status: 'ACTIVE',
    seats: buildSeatList('A', 30, '21000000-0000-4000-8000')
  }),
  Object.freeze({
    id: '20000000-0000-4000-8000-000000000002',
    fleetCode: 'TRAVEL-001',
    name: 'HiAce Travel 01',
    vehicleType: 'TRAVEL',
    capacity: 8,
    status: 'ACTIVE',
    seats: buildSeatList('T', 8, '22000000-0000-4000-8000')
  })
]);

const ROUTE_FIXTURES = Object.freeze([
  Object.freeze({
    id: '30000000-0000-4000-8000-000000000001',
    routeCode: 'SBY-JKT',
    originCity: 'Surabaya',
    destinationCity: 'Jakarta',
    boardingPoint: 'Terminal Bungurasih',
    droppingPoint: 'Terminal Pulo Gebang',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '30000000-0000-4000-8000-000000000002',
    routeCode: 'JKT-SBY',
    originCity: 'Jakarta',
    destinationCity: 'Surabaya',
    boardingPoint: 'Terminal Pulo Gebang',
    droppingPoint: 'Terminal Bungurasih',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '30000000-0000-4000-8000-000000000003',
    routeCode: 'YOG-BDG',
    originCity: 'Yogyakarta',
    destinationCity: 'Bandung',
    boardingPoint: 'Terminal Giwangan',
    droppingPoint: 'Terminal Leuwipanjang',
    status: 'ACTIVE'
  })
]);

function addHoursToMysqlUtc(baseStr, hours) {
  const iso = `${baseStr.replace(' ', 'T').slice(0, 19)}Z`;
  const dt = new Date(Date.parse(iso) + hours * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}.000000`;
}

function buildScheduleFixtures(seedBaseAt) {
  return [
    {
      id: '40000000-0000-4000-8000-000000000001',
      route: ROUTE_FIXTURES[0],
      fleet: FLEET_FIXTURES[0],
      departureAt: addHoursToMysqlUtc(seedBaseAt, 34), // +34h UTC (10:00 UTC / 17:00 WIB next day)
      arrivalAt: addHoursToMysqlUtc(seedBaseAt, 46),
      unitPrice: 350000,
      currency: 'IDR',
      status: 'DRAFT',
      seatIdPrefix: '41000000-0000-4000-8000'
    },
    {
      id: '40000000-0000-4000-8000-000000000002',
      route: ROUTE_FIXTURES[2],
      fleet: FLEET_FIXTURES[1],
      departureAt: addHoursToMysqlUtc(seedBaseAt, 48),
      arrivalAt: addHoursToMysqlUtc(seedBaseAt, 56),
      unitPrice: 250000,
      currency: 'IDR',
      status: 'DRAFT',
      seatIdPrefix: '42000000-0000-4000-8000'
    }
  ];
}

async function seedTransport(conn, { seedBaseAt = DEFAULT_SEED_BASE_AT } = {}) {
  const counts = { fleets: 0, fleetSeats: 0, routes: 0, schedules: 0, scheduleSeats: 0, assignments: 0 };
  const existing = { fleets: 0, routes: 0, schedules: 0, assignments: 0 };

  await conn.beginTransaction();
  try {
    for (const fleet of FLEET_FIXTURES) {
      const [rows] = await conn.execute(
        'SELECT id, fleet_code, vehicle_type, capacity FROM fleets WHERE id = ? OR fleet_code = ?',
        [fleet.id, fleet.fleetCode]
      );
      if (rows.length > 0) {
        const cur = rows[0];
        if (
          cur.id !== fleet.id ||
          cur.fleet_code !== fleet.fleetCode ||
          cur.vehicle_type !== fleet.vehicleType ||
          Number(cur.capacity) !== fleet.capacity
        ) {
          throw new Error(`Seed conflict on fleet ${fleet.fleetCode}`);
        }
        existing.fleets += 1;
      } else {
        await conn.execute(
          `INSERT INTO fleets (id, fleet_code, name, vehicle_type, capacity, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [fleet.id, fleet.fleetCode, fleet.name, fleet.vehicleType, fleet.capacity, fleet.status, seedBaseAt, seedBaseAt]
        );
        counts.fleets += 1;

        for (const seat of fleet.seats) {
          await conn.execute(
            `INSERT INTO fleet_seats (id, fleet_id, seat_label, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [seat.id, fleet.id, seat.seatLabel, seat.sortOrder, seedBaseAt, seedBaseAt]
          );
          counts.fleetSeats += 1;
        }
      }
    }

    for (const route of ROUTE_FIXTURES) {
      const [rows] = await conn.execute(
        'SELECT id, route_code, origin_city, destination_city FROM routes WHERE id = ? OR route_code = ?',
        [route.id, route.routeCode]
      );
      if (rows.length > 0) {
        const cur = rows[0];
        if (
          cur.id !== route.id ||
          cur.route_code !== route.routeCode ||
          cur.origin_city !== route.originCity ||
          cur.destination_city !== route.destinationCity
        ) {
          throw new Error(`Seed conflict on route ${route.routeCode}`);
        }
        existing.routes += 1;
      } else {
        await conn.execute(
          `INSERT INTO routes (id, route_code, origin_city, destination_city, boarding_point, dropping_point, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            route.id,
            route.routeCode,
            route.originCity,
            route.destinationCity,
            route.boardingPoint,
            route.droppingPoint,
            route.status,
            seedBaseAt,
            seedBaseAt
          ]
        );
        counts.routes += 1;
      }
    }

    const schedules = buildScheduleFixtures(seedBaseAt);
    for (const sched of schedules) {
      const [rows] = await conn.execute(
        'SELECT id, route_id, fleet_id, unit_price, status FROM schedules WHERE id = ?',
        [sched.id]
      );
      if (rows.length > 0) {
        const cur = rows[0];
        if (
          cur.route_id !== sched.route.id ||
          cur.fleet_id !== sched.fleet.id ||
          Number(cur.unit_price) !== sched.unitPrice
        ) {
          throw new Error(`Seed conflict on schedule ${sched.id}`);
        }
        existing.schedules += 1;
      } else {
        await conn.execute(
          `INSERT INTO schedules
            (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
             origin_city, destination_city, boarding_point, dropping_point,
             fleet_code, fleet_name, vehicle_type, capacity, published_at, cancelled_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
          [
            sched.id,
            sched.route.id,
            sched.fleet.id,
            sched.departureAt,
            sched.arrivalAt,
            sched.unitPrice,
            sched.currency,
            sched.status,
            sched.route.originCity,
            sched.route.destinationCity,
            sched.route.boardingPoint,
            sched.route.droppingPoint,
            sched.fleet.fleetCode,
            sched.fleet.name,
            sched.fleet.vehicleType,
            sched.fleet.capacity,
            seedBaseAt,
            seedBaseAt
          ]
        );
        counts.schedules += 1;

        const scheduleSeats = buildSeatList(
          sched.fleet.vehicleType === 'BUS' ? 'A' : 'T',
          sched.fleet.capacity,
          sched.seatIdPrefix
        );
        for (const s of scheduleSeats) {
          await conn.execute(
            `INSERT INTO schedule_seats
              (id, schedule_id, seat_label, sort_order, status, reservation_id, booking_id, expires_at, sold_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'AVAILABLE', NULL, NULL, NULL, NULL, ?, ?)`,
            [s.id, sched.id, s.seatLabel, s.sortOrder, seedBaseAt, seedBaseAt]
          );
          counts.scheduleSeats += 1;
        }
      }
    }

    const targetScheduleId = schedules[0].id;
    const [assignRows] = await conn.execute(
      'SELECT schedule_id, operator_id, assigned_by FROM operator_assignments WHERE schedule_id = ? AND operator_id = ?',
      [targetScheduleId, SEED_ASSIGNED_OPERATOR_ID]
    );
    if (assignRows.length > 0) {
      existing.assignments += 1;
    } else {
      await conn.execute(
        `INSERT INTO operator_assignments (schedule_id, operator_id, assigned_by, assigned_at, revoked_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?)`,
        [targetScheduleId, SEED_ASSIGNED_OPERATOR_ID, SEED_ADMIN_ID, seedBaseAt, seedBaseAt]
      );
      counts.assignments += 1;
    }

    await conn.commit();
    return { owner: 'transport', seedBaseAt, inserted: counts, existing };
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

module.exports = {
  DEFAULT_SEED_BASE_AT,
  SEED_ADMIN_ID,
  SEED_ASSIGNED_OPERATOR_ID,
  FLEET_FIXTURES,
  ROUTE_FIXTURES,
  buildScheduleFixtures,
  seedTransport
};
