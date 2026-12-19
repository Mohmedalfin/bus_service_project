import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadServiceConfig, parseStrictInt, SERVICES, ConfigError, createLogger } from '../src/index.js';

const ok = { NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '3000' };

test('registry has 9 unique ports 3000-3008', () => {
  assert.deepEqual(SERVICES.map((s) => s.port), [3000, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008]);
});

test('strict integer parsing', () => {
  for (const bad of ['80abc', '-1', '3.5', '1e3', '', '0', '70000']) assert.equal(parseStrictInt(bad, { min: 1, max: 65535 }), null);
  assert.equal(parseStrictInt('3001', { min: 1, max: 65535 }), 3001);
});

test('valid config loads; invalid fails without leaking values', () => {
  assert.equal(loadServiceConfig('api-gateway', ok).port, 3000);
  assert.throws(() => loadServiceConfig('api-gateway', { ...ok, PORT: 'secretvalue' }), (e) => e instanceof ConfigError && !e.message.includes('secretvalue'));
  assert.throws(() => loadServiceConfig('api-gateway', { ...ok, HOST: '0.0.0.0' }), ConfigError);
  assert.throws(() => loadServiceConfig('api-gateway', { ...ok, NODE_ENV: 'production' }), ConfigError);
});

test('logger drops non-allowlisted fields', () => {
  let out = '';
  createLogger({ service: 's', stream: { write: (c) => (out += c) } }).info('e', { status: 200, password: 'x', authorization: 'Bearer y' });
  assert.ok(!out.includes('password') && !out.includes('Bearer'));
  assert.ok(out.includes('"status":200'));
});
