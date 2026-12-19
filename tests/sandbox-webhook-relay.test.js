const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createWebhookRelay } = require('../scripts/sandbox-webhook-relay');

test('Tunnel relay exposes only the exact webhook POST, preserves bytes and drops caller credentials', async (t) => {
  let forwarded = 0;
  const gateway = http.createServer((req, res) => {
    forwarded += 1;
    assert.equal(req.url, '/api/v1/webhooks/midtrans');
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['x-service-authorization'], undefined);
    req.pipe(res);
  });
  await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  const relay = createWebhookRelay({ gatewayOrigin: `http://127.0.0.1:${gateway.address().port}` });
  await new Promise((resolve) => relay.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => relay.close(resolve));
    await new Promise((resolve) => gateway.close(resolve));
  });
  const origin = `http://127.0.0.1:${relay.address().port}`;
  for (const path of ['/', '/health/ready', '/api/v1/bookings', '/internal/v1/issuances', '/api/v1/webhooks/midtrans?x=1']) {
    assert.equal((await fetch(origin + path, { method: 'POST' })).status, 404);
  }
  assert.equal((await fetch(origin + '/api/v1/webhooks/midtrans')).status, 404);
  assert.equal(forwarded, 0);
  const body = '{ "order_id": "relay-fixture" }';
  const response = await fetch(origin + '/api/v1/webhooks/midtrans', {
    method: 'POST', body, headers: { authorization: 'test-only', 'x-service-authorization': 'test-only' }
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), body);
  assert.equal(forwarded, 1);
  assert.throws(() => createWebhookRelay({ gatewayOrigin: 'https://example.com' }));
});
