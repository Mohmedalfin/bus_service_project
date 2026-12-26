const test = require('node:test');
const assert = require('node:assert/strict');
const { createMidtransClient } = require('../src/clients/midtrans.client');
const { createCheckoutService } = require('../src/services/checkout.service');

for (const { serverKey, enabledPayments, code } of [
  { serverKey: 'test-only', enabledPayments: [], code: 'PAYMENT_METHOD_UNSUPPORTED' },
  { serverKey: '', enabledPayments: ['bca_va'], code: 'UPSTREAM_UNAVAILABLE' }
]) {
  test(`Checkout preflight rejects ${code} before any payment persistence or dispatch`, async () => {
    let databaseTouched = false;
    const service = createCheckoutService({
      db: { withTransaction() { databaseTouched = true; throw new Error('Unexpected persistence'); } },
      internalClients: {
        async getBookingEligibility() { return { customer_id: 'customer', booking_id: 'booking' }; }
      },
      midtransClient: createMidtransClient({ serverKey, enabledPayments })
    });
    await assert.rejects(service.initiatePayment({
      bookingId: 'booking', actor: { id: 'customer' }, context: {}
    }), (error) => error.code === code && error.statusCode === 503);
    assert.equal(databaseTouched, false);
  });
}

test('Configured Sandbox checkout passes preflight without an HTTP request', () => {
  const client = createMidtransClient({ serverKey: 'test-only', enabledPayments: ['bca_va'] });
  assert.doesNotThrow(() => client.assertCheckoutConfigured());
});
