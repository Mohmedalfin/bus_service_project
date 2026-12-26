const crypto = require('node:crypto');
const { createOwnerPool } = require('../../packages/shared-utils');
const { getOwnerCredentials, openDedicatedConnection } = require('./cli-utils');
const { loadConfig } = require('../../apps/transport-service/src/config/env');
const { createAssignmentService } = require('../../apps/transport-service/src/services/assignment.service');
const { createFleetService } = require('../../apps/transport-service/src/services/fleet.service');
const { createScheduleService } = require('../../apps/transport-service/src/services/schedule.service');
const { SEED_ADMIN_ID } = require('../../apps/transport-service/seeds/foundation.seed');

// Menyiapkan satu jadwal yang check-in-nya sudah dibuka dan masih dapat dipesan, lalu menugaskan semua petugas aktif.
// Hanya untuk database development lokal. Data lama tidak diubah; semua lewat domain service.
const MINUTE = 60000;
const DEPART_IN = 57; // kurang dari 60 menit: check-in langsung dibuka (BR-CHK-03)
const MIN_LEFT = 25; // jadwal demo sebelumnya dipakai lagi selama masih sempat dipesan
const DURATION_HOURS = 4;
const SEATS = Array.from({ length: 12 }, (_, i) => ({ seat_label: `${Math.floor(i / 4) + 1}${'ABCD'[i % 4]}`, sort_order: i + 1 }));
const mysqlUtc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

async function activeOperators({ host, port }) {
  const { user, password } = getOwnerCredentials('user', 'dev', 'runtime');
  const conn = await openDedicatedConnection({ host, port, user, password, database: 'user_db' });
  try {
    const [rows] = await conn.execute('SELECT id, email FROM users WHERE role = ? AND status = ? ORDER BY created_at, id', ['OPERATOR', 'ACTIVE']);
    return rows;
  } finally {
    await conn.end();
  }
}

async function freeDemoFleet(db, context, departureAt, arrivalAt) {
  const [free] = await db.withConnection(async (conn) => (await conn.execute(
    `SELECT id FROM fleets f WHERE fleet_code LIKE 'DEMO-%' AND status = 'ACTIVE' AND NOT EXISTS (
       SELECT 1 FROM schedules s WHERE s.fleet_id = f.id AND s.status <> 'CANCELLED' AND s.departure_at < ? AND s.arrival_at > ?) LIMIT 1`,
    [arrivalAt, departureAt]
  ))[0]);
  if (free) {
    return free.id;
  }
  const code = `DEMO-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const fleet = await createFleetService({ db }).createFleet({ input: { fleetCode: code, name: `Bus ${code}`, vehicleType: 'BUS', capacity: SEATS.length, seats: SEATS }, ...context });
  return fleet.id;
}

async function main() {
  const config = loadConfig();
  if (config.dbConfig?.database !== 'transport_db' || process.env.NODE_ENV === 'production') {
    throw new Error('Jadwal demo petugas hanya untuk transport_db development lokal. Periksa apps/transport-service/.env.');
  }
  const operators = await activeOperators(config.dbConfig);
  if (operators.length === 0) {
    throw new Error('Belum ada akun petugas aktif. Buat dulu di admin, menu Petugas.');
  }
  const db = createOwnerPool(config.dbConfig);
  try {
    const context = { actorId: SEED_ADMIN_ID, requestId: crypto.randomUUID() };
    const schedules = createScheduleService({ db, bookingCutoffSeconds: config.bookingCutoffSeconds });
    const now = Date.now();
    const [current] = await db.withConnection(async (conn) => (await conn.execute(
      `SELECT s.id FROM schedules s JOIN fleets f ON f.id = s.fleet_id
       WHERE f.fleet_code LIKE 'DEMO-%' AND s.status = 'PUBLISHED' AND s.departure_at BETWEEN ? AND ? ORDER BY s.departure_at DESC LIMIT 1`,
      [mysqlUtc(now + MIN_LEFT * MINUTE), mysqlUtc(now + 60 * MINUTE)]
    ))[0]);
    let scheduleId = current?.id;
    if (!scheduleId) {
      const [route] = await db.withConnection(async (conn) => (await conn.execute("SELECT id FROM routes WHERE status = 'ACTIVE' ORDER BY route_code = 'SBY-JKT' DESC LIMIT 1"))[0]);
      if (!route) {
        throw new Error('Belum ada rute aktif. Buat dulu di admin, menu Rute.');
      }
      const departure = Math.floor((now + DEPART_IN * MINUTE) / (5 * MINUTE)) * 5 * MINUTE;
      const times = { departureAt: mysqlUtc(departure), arrivalAt: mysqlUtc(departure + DURATION_HOURS * 60 * MINUTE) };
      const fleetId = await freeDemoFleet(db, context, times.departureAt, times.arrivalAt);
      const draft = await schedules.createDraftSchedule({ input: { routeId: route.id, fleetId, unitPrice: 100000, ...times }, ...context });
      scheduleId = draft.schedule_id;
      await schedules.publishSchedule({ scheduleId, ...context });
    }
    // Peran dan status sudah dibaca langsung dari user_db di atas; script ini tidak punya token admin untuk INT-03.
    const assignments = createAssignmentService({ db, userClient: { lookupIdentity: async () => ({ role: 'OPERATOR', status: 'ACTIVE' }) } });
    for (const operator of operators) {
      await assignments.assignOperator({ scheduleId, operatorId: operator.id, actor: { id: SEED_ADMIN_ID }, context });
    }
    const trip = await schedules.getScheduleById(scheduleId);
    const departure = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(trip.departure_at)).replace('.', ':');
    process.stdout.write([
      `Jadwal demo ${current ? 'sebelumnya dipakai lagi' : 'dibuat'}: berangkat ${departure} WIB, check-in sudah dibuka.`,
      `Pesan tiketnya : http://127.0.0.1:5173/trip/${scheduleId}/kursi?pax=1`,
      `Pindai tiketnya: http://127.0.0.1:5175/jadwal/${scheduleId}/pindai`,
      `Petugas yang ditugaskan (${operators.length}): ${operators.slice(0, 5).map((o) => o.email).join(', ')}${operators.length > 5 ? ', ...' : ''}`,
      ''
    ].join('\n'));
  } finally {
    await db.closeDatabase();
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Demo petugas gagal: ${error.code || error.name}: ${error.message}\n`);
    process.exitCode = 1;
  });
}
