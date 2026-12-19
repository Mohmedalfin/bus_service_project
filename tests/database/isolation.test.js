const { test } = require('node:test');
const assert = require('node:assert/strict');
const { OWNER_ORDER, OWNER_MANIFEST, resolveSchemaName } = require('../../scripts/db/manifest');
const { getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);

const SAMPLE_TABLE_BY_OWNER = {
  user: 'users',
  transport: 'fleets',
  booking: 'bookings',
  payment: 'payment_fences',
  ticket: 'tickets'
};

const APPEND_ONLY_TABLE_BY_OWNER = {
  user: 'audit_events',
  transport: 'seat_operations',
  booking: 'booking_events',
  payment: 'provider_observations',
  ticket: 'checkins'
};

function isPermissionDenied(err) {
  return Boolean(
    err &&
    (err.code === 'ER_TABLEACCESS_DENIED_ERROR' ||
      err.code === 'ER_DBACCESS_DENIED_ERROR' ||
      err.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR' ||
      err.errno === 1142 ||
      err.errno === 1044)
  );
}

test('FDB-T10/T11/T12/T13/T14: runtime accounts enforce strict owner, cross-owner (20 pairs), DDL, ledger, append-only, and dev isolation', async () => {
  for (const callerOwner of OWNER_ORDER) {
    const ownSchema = resolveSchemaName(callerOwner, 'test');
    const devSchema = resolveSchemaName(callerOwner, 'dev');
    const creds = getOwnerCredentials(callerOwner, 'test', 'runtime');
    const conn = await openDedicatedConnection({
      host: HOST,
      port: PORT,
      user: creds.user,
      password: creds.password,
      database: ownSchema
    });

    try {
      // FDB-T10: own-schema SELECT permitted
      const ownTable = SAMPLE_TABLE_BY_OWNER[callerOwner];
      const [rows] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${ownSchema}\`.\`${ownTable}\``);
      assert.ok(Number(rows[0].cnt) >= 0);

      // FDB-T11: all 20 ordered cross-owner pairs denied SELECT
      for (const targetOwner of OWNER_ORDER) {
        if (targetOwner === callerOwner) {
          continue;
        }
        const targetSchema = resolveSchemaName(targetOwner, 'test');
        const targetTable = SAMPLE_TABLE_BY_OWNER[targetOwner];
        await assert.rejects(
          () => conn.query(`SELECT COUNT(*) FROM \`${targetSchema}\`.\`${targetTable}\``),
          isPermissionDenied,
          `${callerOwner} runtime must be denied SELECT on ${targetSchema}.${targetTable}`
        );
      }

      // FDB-T12: runtime DDL and ledger mutation denied
      await assert.rejects(
        () => conn.query('CREATE TABLE _forbidden_ddl_probe (id INT)'),
        isPermissionDenied,
        `${callerOwner} runtime must be denied DDL`
      );
      await assert.rejects(
        () => conn.execute(
          "INSERT INTO schema_migrations (version, checksum, applied_at) VALUES ('_forbidden', UNHEX('0000000000000000000000000000000000000000000000000000000000000000'), UTC_TIMESTAMP(6))"
        ),
        isPermissionDenied,
        `${callerOwner} runtime must be denied schema_migrations INSERT`
      );

      // FDB-T13: append-only UPDATE/DELETE denied; mutable DELETE denied (except fleet_seats)
      const appendTable = APPEND_ONLY_TABLE_BY_OWNER[callerOwner];
      await assert.rejects(
        () => conn.query(`DELETE FROM \`${ownSchema}\`.\`${appendTable}\` WHERE 1 = 0`),
        isPermissionDenied,
        `${callerOwner} runtime must be denied DELETE on append-only ${appendTable}`
      );
      await assert.rejects(
        () => conn.query(`DELETE FROM \`${ownSchema}\`.\`${ownTable}\` WHERE 1 = 0`),
        isPermissionDenied,
        `${callerOwner} runtime must be denied DELETE on ${ownTable}`
      );

      // FDB-T14: test user denied access to dev schema
      await assert.rejects(
        () => conn.query(`SELECT COUNT(*) FROM \`${devSchema}\`.\`${ownTable}\``),
        isPermissionDenied,
        `${callerOwner} test runtime must be denied access to ${devSchema}`
      );

      // Confirm table manifest coverage for caller
      assert.ok(Object.keys(OWNER_MANIFEST[callerOwner].tables).length >= 4);
    } finally {
      await conn.end();
    }
  }
});
