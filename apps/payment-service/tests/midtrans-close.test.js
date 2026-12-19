const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createMidtransClient } = require('../src/clients/midtrans.client');
const { loadConfig } = require('../src/config/env');

test('Sandbox notification override rejects unsafe configuration', () => {
  for (const url of ['http://example.com/api/v1/webhooks/midtrans', 'https://user:pass@example.com/api/v1/webhooks/midtrans', 'https://127.0.0.1/api/v1/webhooks/midtrans', 'https://example.com/other', 'https://example.com/api/v1/webhooks/midtrans?token=x']) {
    assert.throws(() => loadConfig({ loadEnvFile: false, env: { MIDTRANS_NOTIFICATION_URL: url } }), { name: 'ConfigError' });
  }
});

test('Snap closure reconciles session and transaction without treating 404 or timeout as proof', async (t) => {
  let selected = false;
  let paid = false;
  let sessionCancelled = false;
  let cancelUncertain = false;
  let statusUnavailable = false;
  let cancelCount = 0;
  const server = http.createServer((req, res) => {
    req.resume();
    res.setHeader('content-type', 'application/json');
    if (req.url === '/snap/v1/transactions/token/cancel') {
      cancelCount += 1;
      if (cancelUncertain) {
        res.statusCode = 500;
        res.end('{}');
        return;
      }
      sessionCancelled = true;
      res.end(JSON.stringify({ canceled_at: '2026-12-19T10:00:00Z' }));
      return;
    }
    if (req.url === '/v2/order/cancel') {
      selected = false;
      res.end('{}');
      return;
    }
    if (statusUnavailable && sessionCancelled) {
      res.statusCode = 503;
      res.end('{}');
      return;
    }
    if (!selected && !paid) {
      res.statusCode = 404;
      res.end(JSON.stringify({ status_code: '404' }));
      return;
    }
    res.end(JSON.stringify({ order_id: 'order', transaction_status: paid ? 'settlement' : 'pending' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const client = createMidtransClient({ snapOrigin: origin, apiOrigin: origin, serverKey: 'test-only', nodeEnv: 'test', enabledPayments: ['bca_va'] });

  const absentToken = await client.closeCheckout({ orderId: 'order' });
  assert.equal(absentToken.found, false);
  assert.equal(absentToken.sessionProof, null);

  cancelUncertain = true;
  const uncertain = await client.closeCheckout({ orderId: 'order', checkoutToken: 'token' });
  assert.equal(uncertain.sessionProof, null);
  cancelUncertain = false;

  const beforeSelection = await client.closeCheckout({ orderId: 'order', checkoutToken: 'token' });
  assert.equal(beforeSelection.statusVerified, true);
  assert.equal(beforeSelection.found, false);
  assert.equal(beforeSelection.sessionProof.state, 'CANCELLED');

  selected = true;
  const selectedResult = await client.closeCheckout({ orderId: 'order', checkoutToken: 'token', sessionProof: beforeSelection.sessionProof });
  assert.equal(selectedResult.statusVerified, true);
  assert.equal(selectedResult.found, false);

  sessionCancelled = false;
  statusUnavailable = true;
  const interrupted = await client.closeCheckout({ orderId: 'order', checkoutToken: 'token' });
  assert.equal(interrupted.statusVerified, false);
  assert.equal(interrupted.sessionProof.state, 'CANCELLED');
  statusUnavailable = false;

  paid = true;
  const previousCancelCount = cancelCount;
  const successful = await client.closeCheckout({ orderId: 'order', checkoutToken: 'token' });
  assert.equal(successful.raw.transaction_status, 'settlement');
  assert.equal(cancelCount, previousCancelCount, 'paid transactions must never be cancelled');

  await assert.rejects(client.createCheckout({ orderId: 'short', durationMinutes: 4 }), { code: 'INVALID_STATE' });
});
