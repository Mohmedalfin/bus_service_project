const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AppError } = require('@travel-booking/shared-utils');
const { createPaymentCaseService } = require('../src/services/payment-case.service');

const job = { id: 'job-1', resource_id: 'booking-1', operation_id: 'op-1', lease_token: 'lease-1', attempt_count: 1 };

function fixture({ reason, events = [{ status: 'SUCCESS', observation_id: 'obs-1' }], reply = { case_id: 'case-1', reason: 'X' } }) {
  const sent = [];
  const writes = [];
  const conn = {
    async execute(sql, params) {
      if (sql.includes('FROM payment_inbox')) {
        return [events.map((fact) => ({ evidence: { fact } }))];
      }
      if (sql.includes('FROM bookings')) {
        return [[{ id: 'booking-1', payment_id: 'pay-1', exception_reason: reason }]];
      }
      if (sql.startsWith('SELECT')) {
        return [[{ now_utc: '2026-12-26 03:00:00.000000' }]];
      }
      writes.push({ sql, params });
      return [{ affectedRows: 1 }];
    }
  };
  conn.query = conn.execute;
  const run = (fn) => fn(conn);
  const service = createPaymentCaseService({
    db: { withConnection: run, withTransaction: run },
    paymentClient: {
      async createReconciliationCase(bookingId, command) {
        sent.push({ bookingId, command });
        if (reply instanceof Error) {
          throw reply;
        }
        return reply;
      }
    }
  });
  return { service, sent, writes };
}

test('payment case: exception reasons map to PRD-02 codes and the first success evidence is used', async () => {
  const expected = {
    LATE_PAYMENT: 'LATE_PAYMENT',
    TRIP_DEPARTED: 'TRIP_DEPARTED',
    SEAT_OWNERSHIP_LOST: 'SEAT_OWNERSHIP_LOST',
    RESERVATION_NOT_HELD: 'SEAT_OWNERSHIP_LOST',
    RESERVATION_NOT_FOUND: 'SEAT_OWNERSHIP_LOST'
  };
  for (const [reason, caseReason] of Object.entries(expected)) {
    const events = [{ status: 'SUCCESS', observation_id: 'obs-2' }, { status: 'SUCCESS', observation_id: 'obs-1' }, { status: 'PENDING', observation_id: 'obs-0' }];
    const f = fixture({ reason, events });
    assert.equal((await f.service.executeReconcileJob({ job })).outcome, 'CASE_LINKED');
    assert.deepEqual(f.sent, [{
      bookingId: 'booking-1',
      command: { schema_version: 1, operation_id: 'op-1', payment_id: 'pay-1', observation_id: 'obs-1', reason: caseReason }
    }]);
    assert.ok(f.writes.some((w) => w.sql.includes('payment_case_id') && w.params.includes('case-1')));
  }
});

test('payment case: unknown reasons and definitive rejections stop for review, never guess or link', async () => {
  const unknown = fixture({ reason: 'PAYMENT_FACT_INVALID' });
  assert.equal((await unknown.service.executeReconcileJob({ job })).outcome, 'NEEDS_REVIEW');
  assert.equal(unknown.sent.length, 0);

  const noEvidence = fixture({ reason: 'LATE_PAYMENT', events: [] });
  assert.equal((await noEvidence.service.executeReconcileJob({ job })).outcome, 'NEEDS_REVIEW');

  const reject = (retryable) => new AppError({ code: 'CASE_REJECTED', message: 'x', statusCode: 409, retryable });
  const rejected = fixture({ reason: 'LATE_PAYMENT', reply: reject(false) });
  assert.equal((await rejected.service.executeReconcileJob({ job })).outcome, 'NEEDS_REVIEW');
  assert.ok(!rejected.writes.some((w) => w.sql.includes('payment_case_id')));

  const outage = fixture({ reason: 'LATE_PAYMENT', reply: reject(true) });
  assert.equal((await outage.service.executeReconcileJob({ job: { ...job, attempt_count: 5000 } })).outcome, 'RETRY');
});
