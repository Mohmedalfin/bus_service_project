const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { createMidtransClient } = require('../../apps/payment-service/src/clients/midtrans.client');

async function main() {
  if (process.env.RUN_MIDTRANS_SANDBOX !== '1') {
    throw new Error('Set RUN_MIDTRANS_SANDBOX=1 to create synthetic Sandbox checkouts');
  }
  const config = require('dotenv').parse(fs.readFileSync('apps/payment-service/.env'));
  const client = createMidtransClient({
    snapOrigin: 'https://app.sandbox.midtrans.com', apiOrigin: 'https://api.sandbox.midtrans.com',
    serverKey: config.MIDTRANS_SERVER_KEY, signatureSecretKey: config.MIDTRANS_SIGNATURE_SECRET_KEY,
    enabledPayments: ['bca_va']
  });
  const reports = [];
  for (const selected of [false, true]) {
    const orderId = `CAP-${crypto.randomUUID()}`;
    const checkout = await client.createCheckout({
      orderId, grossAmount: 10000, durationMinutes: 10,
      startTimeMysqlUtc: new Date().toISOString().replace('T', ' ').replace('Z', '000')
    });
    try {
      const initial = await client.queryStatus(orderId);
      assert.equal(initial.found, false);
      if (selected) {
        fs.writeFileSync('secrets/live-close-checkout.html', `<meta http-equiv="refresh" content="0;url=${checkout.redirectUrl}">`);
        process.stdout.write('OPEN_BCA_CHECKOUT: secrets/live-close-checkout.html (no payment required)\n');
        const deadline = Date.now() + 120000;
        let pending = false;
        while (Date.now() < deadline) {
          const status = await client.queryStatus(orderId);
          if (status.found && status.raw.transaction_status === 'pending') {
            pending = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        assert.ok(pending, 'Select BCA VA on the official checkout before the deadline');
      }
      let result;
      for (let retry = 0; retry < 3; retry += 1) {
        result = await client.closeCheckout({ orderId, checkoutToken: checkout.token, sessionProof: result && result.sessionProof });
        if (result.statusVerified && result.sessionProof && (!result.found || result.raw.transaction_status === 'cancel')) {
          break;
        }
      }
      assert.equal(result.statusVerified, true);
      assert.equal(result.sessionProof && result.sessionProof.state, 'CANCELLED');
      assert.ok(!result.found || result.raw.transaction_status === 'cancel');
      reports.push({ order_id: orderId, selected, session_closed: true, transaction_status: result.found ? result.raw.transaction_status : 'NOT_FOUND' });
      fs.writeFileSync('secrets/live-capability-evidence.json', JSON.stringify(reports, null, 2));
      process.stdout.write(`CLOSE_CAPABILITY_PASS selected=${selected}\n`);
    } finally {
      // Cleanup only this script's checkout; closeCheckout never cancels verified success.
      await client.closeCheckout({ orderId, checkoutToken: checkout.token });
    }
  }
}

main().catch((err) => {
  process.stderr.write(`${err.code || err.name}: Sandbox capability check did not complete\n`);
  process.exitCode = 1;
});
