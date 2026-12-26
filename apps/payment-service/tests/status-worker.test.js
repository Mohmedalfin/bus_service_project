const test = require('node:test');
const assert = require('node:assert/strict');
const { createStatusWorker } = require('../src/workers/status.worker');

test('Status reconciliation verifies provider evidence without relying on webhook or browser callbacks', async () => {
  const calls = [];
  const rows = [{ id: '1', provider_order_id: 'order-a' }, { id: '2', provider_order_id: 'order-b' }];
  const worker = createStatusWorker({
    db: { withConnection: (work) => work({ execute: async (_sql, args) => { calls.push(args); return [rows]; } }) },
    midtransClient: { queryStatus: async (order) => order === 'order-a'
      ? { found: true, raw: { transaction_status: 'settlement' } } : { found: false } },
    notificationService: { ingestAuthoritativeProviderStatus: async (input) => { calls.push(input); } }
  });
  await worker.runOnce();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { providerOrderId: 'order-a', rawProviderResponse: { transaction_status: 'settlement' }, source: 'STATUS_QUERY' });
});

test('A failed provider lookup does not prevent other payments from reconciling; keyset cursor rotates', async () => {
  const cursors = [];
  const ingested = [];
  const worker = createStatusWorker({
    batchSize: 2,
    db: { withConnection: (work) => work({ execute: async (_sql, [cursor]) => {
      cursors.push(cursor);
      return [cursor ? [] : [{ id: '1', provider_order_id: 'broken' }, { id: '2', provider_order_id: 'paid' }]];
    } }) },
    midtransClient: { queryStatus: async (order) => {
      if (order === 'broken') { throw new Error('timeout'); }
      return { found: true, raw: {} };
    } },
    notificationService: { ingestAuthoritativeProviderStatus: async (input) => { ingested.push(input.providerOrderId); } }
  });
  await worker.runOnce();
  await worker.runOnce();
  await worker.runOnce();
  assert.deepEqual(cursors, ['', '2', '']);
  assert.deepEqual(ingested, ['paid', 'paid']);
});
