const OWNER_ORDER = Object.freeze(['user', 'transport', 'booking', 'payment', 'ticket']);

const OWNER_MANIFEST = Object.freeze({
  user: Object.freeze({
    owner: 'user',
    appDir: 'apps/user-service',
    canonicalSchema: 'user_db',
    migrationsDir: 'apps/user-service/migrations',
    seedFile: 'apps/user-service/seeds/foundation.seed.js',
    tables: Object.freeze({
      schema_migrations: Object.freeze({ runtimePrivs: 'SELECT', kind: 'ledger' }),
      users: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      account_operations: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      audit_events: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' })
    })
  }),
  transport: Object.freeze({
    owner: 'transport',
    appDir: 'apps/transport-service',
    canonicalSchema: 'transport_db',
    migrationsDir: 'apps/transport-service/migrations',
    seedFile: 'apps/transport-service/seeds/foundation.seed.js',
    tables: Object.freeze({
      schema_migrations: Object.freeze({ runtimePrivs: 'SELECT', kind: 'ledger' }),
      fleets: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      fleet_seats: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE, DELETE', kind: 'layout_replaceable' }),
      routes: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      schedules: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      reservations: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      schedule_seats: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      reservation_items: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      seat_operations: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      operator_assignments: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      audit_events: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' })
    })
  }),
  booking: Object.freeze({
    owner: 'booking',
    appDir: 'apps/booking-service',
    canonicalSchema: 'booking_db',
    migrationsDir: 'apps/booking-service/migrations',
    seedFile: null,
    tables: Object.freeze({
      schema_migrations: Object.freeze({ runtimePrivs: 'SELECT', kind: 'ledger' }),
      bookings: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      booking_items: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      booking_operations: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      booking_events: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      payment_inbox: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      recovery_jobs: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' })
    })
  }),
  payment: Object.freeze({
    owner: 'payment',
    appDir: 'apps/payment-service',
    canonicalSchema: 'payment_db',
    migrationsDir: 'apps/payment-service/migrations',
    seedFile: null,
    tables: Object.freeze({
      schema_migrations: Object.freeze({ runtimePrivs: 'SELECT', kind: 'ledger' }),
      payment_fences: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      payment_attempts: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      provider_observations: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      payment_cases: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      recovery_jobs: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' })
    })
  }),
  ticket: Object.freeze({
    owner: 'ticket',
    appDir: 'apps/ticket-service',
    canonicalSchema: 'ticket_db',
    migrationsDir: 'apps/ticket-service/migrations',
    seedFile: null,
    tables: Object.freeze({
      schema_migrations: Object.freeze({ runtimePrivs: 'SELECT', kind: 'ledger' }),
      issuance_operations: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' }),
      tickets: Object.freeze({ runtimePrivs: 'SELECT, INSERT, UPDATE', kind: 'mutable' }),
      checkins: Object.freeze({ runtimePrivs: 'SELECT, INSERT', kind: 'append_only' })
    })
  })
});

function resolveSchemaName(owner, env) {
  const entry = OWNER_MANIFEST[owner];
  if (!entry) {
    throw new Error(`Unknown database owner: ${owner}`);
  }
  if (env === 'dev') {
    return entry.canonicalSchema;
  }
  if (env === 'test') {
    return `${entry.canonicalSchema}_test`;
  }
  throw new Error(`Unsupported database environment: ${env}`);
}

function resolveAccountNames(owner, env) {
  if (!OWNER_MANIFEST[owner]) {
    throw new Error(`Unknown database owner: ${owner}`);
  }
  const suffix = env === 'test' ? '_test' : '';
  return {
    runtimeUser: `${owner}${suffix}_app`,
    migratorUser: `${owner}${suffix}_migrator`
  };
}

function getExpectedTableCount() {
  return OWNER_ORDER.reduce(
    (sum, owner) => sum + Object.keys(OWNER_MANIFEST[owner].tables).length,
    0
  );
}

module.exports = {
  OWNER_ORDER,
  OWNER_MANIFEST,
  resolveSchemaName,
  resolveAccountNames,
  getExpectedTableCount
};
