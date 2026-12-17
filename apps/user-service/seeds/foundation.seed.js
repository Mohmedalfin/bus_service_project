const crypto = require('node:crypto');
const argon2 = require('argon2');

const DEFAULT_SEED_BASE_AT = '2026-12-20 00:00:00.000000';

const USER_FIXTURES = Object.freeze([
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000001',
    email: 'admin.seed@example.test',
    fullName: 'Admin Operasional Demo',
    phone: '+6281100000001',
    role: 'ADMIN',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000002',
    email: 'customer1.seed@example.test',
    fullName: 'Pelanggan Demo Satu',
    phone: '+6281100000002',
    role: 'CUSTOMER',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000003',
    email: 'customer2.seed@example.test',
    fullName: 'Pelanggan Demo Dua',
    phone: '+6281100000003',
    role: 'CUSTOMER',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000004',
    email: 'operator1.seed@example.test',
    fullName: 'Petugas Demo Ditugaskan',
    phone: '+6281100000004',
    role: 'OPERATOR',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000005',
    email: 'operator2.seed@example.test',
    fullName: 'Petugas Demo Cadangan',
    phone: '+6281100000005',
    role: 'OPERATOR',
    status: 'ACTIVE'
  }),
  Object.freeze({
    id: '10000000-0000-4000-8000-000000000006',
    email: 'disabled.seed@example.test',
    fullName: 'Akun Nonaktif Demo',
    phone: '+6281100000006',
    role: 'CUSTOMER',
    status: 'DISABLED'
  })
]);

const ARGON2_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32
});

function resolvePasswordForUser(fixture, env = process.env) {
  const specificKey = `SEED_${fixture.role}_PASSWORD`;
  const configured = env[specificKey] || env.SEED_DEFAULT_PASSWORD;
  if (configured && configured.length >= 12) {
    return configured;
  }
  // Generate ephemeral test-only high-entropy password when none supplied; never logged.
  return crypto.randomBytes(24).toString('base64url');
}

async function seedUsers(conn, { seedBaseAt = DEFAULT_SEED_BASE_AT, env = process.env } = {}) {
  let inserted = 0;
  let existing = 0;

  await conn.beginTransaction();
  try {
    for (const fixture of USER_FIXTURES) {
      const [rows] = await conn.execute(
        'SELECT id, email, role, status FROM users WHERE id = ? OR email = ?',
        [fixture.id, fixture.email]
      );

      if (rows.length > 0) {
        const current = rows[0];
        if (
          current.id !== fixture.id ||
          current.email !== fixture.email ||
          current.role !== fixture.role ||
          current.status !== fixture.status
        ) {
          throw new Error(
            `Seed conflict on user fixture ${fixture.email}: existing record differs from expected identity/role/status`
          );
        }
        existing += 1;
        continue;
      }

      const plainPassword = resolvePasswordForUser(fixture, env);
      const passwordHash = await argon2.hash(plainPassword, ARGON2_OPTIONS);
      const disabledAt = fixture.status === 'DISABLED' ? seedBaseAt : null;

      await conn.execute(
        `INSERT INTO users
          (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          fixture.id,
          fixture.email,
          passwordHash,
          fixture.fullName,
          fixture.phone,
          fixture.role,
          fixture.status,
          seedBaseAt,
          seedBaseAt,
          disabledAt
        ]
      );
      inserted += 1;
    }

    await conn.commit();
    return { owner: 'user', seedBaseAt, inserted, existing, totalFixtures: USER_FIXTURES.length };
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

module.exports = {
  DEFAULT_SEED_BASE_AT,
  ARGON2_OPTIONS,
  USER_FIXTURES,
  seedUsers
};
