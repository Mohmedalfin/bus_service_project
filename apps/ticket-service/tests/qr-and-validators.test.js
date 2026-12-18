const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  generateQrBytes,
  encodeQr,
  decodeCanonicalQr,
  generateTicketNumber
} = require('../src/security/qr-codec');
const { isWithinCheckinWindow } = require('../src/services/checkin.service');
const {
  validateIssueCommand,
  validateCheckinCommand,
  validateManifestQuery,
  validateMetricsQuery
} = require('../src/validators/ticket.validator');

test('qr-codec encodes/decodes 32-byte canonical 43-char base64url and rejects non-canonical inputs', () => {
  const bytes = generateQrBytes();
  assert.equal(bytes.length, 32);
  const encoded = encodeQr(bytes);
  assert.equal(encoded.length, 43);

  const decoded = decodeCanonicalQr(encoded);
  assert.ok(Buffer.isBuffer(decoded));
  assert.equal(Buffer.compare(decoded, bytes), 0);

  // Reject wrong length, padding, whitespace, or non-canonical trailing bits
  assert.equal(decodeCanonicalQr(`${encoded}=`), null);
  assert.equal(decodeCanonicalQr(` ${encoded}`), null);
  assert.equal(decodeCanonicalQr(encoded.slice(0, 42)), null);
  assert.equal(decodeCanonicalQr('not-a-valid-qr'), null);
  // Flip non-canonical tail bit in last base64url char (32 bytes = 256 bits, 43 chars = 258 bits -> lower 2 bits must be 0)
  const nonCanonical = `${'A'.repeat(42)}B`;
  assert.equal(decodeCanonicalQr(nonCanonical), null);

  const ticketNo = generateTicketNumber();
  assert.match(ticketNo, /^TKT-[A-Z2-9]{12}$/);
});

test('isWithinCheckinWindow enforces [departure - window, departure)', () => {
  const dep = '2026-12-20 10:00:00.000000';
  assert.equal(isWithinCheckinWindow('2026-12-20 08:59:59.999999', dep, 60), false);
  assert.equal(isWithinCheckinWindow('2026-12-20 09:00:00.000000', dep, 60), true);
  assert.equal(isWithinCheckinWindow('2026-12-20 09:30:00.000000', dep, 60), true);
  assert.equal(isWithinCheckinWindow('2026-12-20 09:59:59.999999', dep, 60), true);
  assert.equal(isWithinCheckinWindow('2026-12-20 10:00:00.000000', dep, 60), false);
});

test('ticket validators reject unknown fields and invalid payloads', () => {
  const opId = crypto.randomUUID();
  const bookingId = crypto.randomUUID();
  const scheduleId = crypto.randomUUID();
  const validQr = encodeQr(generateQrBytes());

  const issue = validateIssueCommand({ schema_version: 1, operation_id: opId, booking_id: bookingId });
  assert.equal(issue.operationId, opId);
  assert.equal(issue.bookingId, bookingId);
  assert.throws(() => validateIssueCommand({ schema_version: 2, operation_id: opId, booking_id: bookingId }), /schema_version/);
  assert.throws(() => validateIssueCommand({ schema_version: 1, operation_id: opId, booking_id: bookingId, extra: true }), /tidak dikenal/);

  const checkin = validateCheckinCommand({ schema_version: 1, operation_id: opId, schedule_id: scheduleId, qr_code: validQr });
  assert.equal(checkin.scheduleId, scheduleId);
  assert.equal(checkin.qrBuffer.length, 32);
  assert.throws(() => validateCheckinCommand({ schema_version: 1, operation_id: opId, schedule_id: scheduleId, qr_code: 'bad' }), /qr_code/);

  const page = validateManifestQuery({ page: '2', limit: '25' });
  assert.deepEqual(page, { page: 2, limit: 25, offset: 25 });
  assert.throws(() => validateManifestQuery({ page: '0', limit: '10' }), /page/);

  const metrics = validateMetricsQuery({
    start_utc: '2026-12-01T00:00:00Z',
    end_utc: '2026-12-02T00:00:00Z'
  });
  assert.ok(metrics.startUtc.startsWith('2026-12-01 00:00:00'));
  assert.throws(
    () => validateMetricsQuery({ start_utc: '2026-12-02T00:00:00Z', end_utc: '2026-12-01T00:00:00Z' }),
    /end_utc/
  );
});
