#!/usr/bin/env node
/*
 * Probe RD-D10 / BR-PAY-03: apakah penutupan sesi Snap terbukti SESUDAH pelanggan memilih metode bayar?
 * Hanya Midtrans Sandbox. Menjalankan adapter nyata `closeCheckout` dari Payment Service.
 * Membaca MIDTRANS_* dari apps/payment-service/.env (tidak pernah dicetak). Laporan tersanitasi
 * ditulis ke logs/sandbox-closure-report.json (di-ignore git): tanpa key, token, URL checkout,
 * nomor VA, atau order ID penuh. Aman untuk ditempel ke chat.
 *
 * Pemakaian: node scripts/testing/sandbox-closure-probe.js
 */
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(ROOT, 'apps/payment-service/.env'), quiet: true });
const { createMidtransClient } = require(path.join(ROOT, 'apps/payment-service/src/clients/midtrans.client.js'));

const SNAP = process.env.MIDTRANS_SNAP_ORIGIN || 'https://app.sandbox.midtrans.com';
const API = process.env.MIDTRANS_API_ORIGIN || 'https://api.sandbox.midtrans.com';
const KEY = process.env.MIDTRANS_SERVER_KEY || '';
const METHOD = (process.env.PROBE_METHOD || 'bca_va').trim();
const AMOUNT = 10000;

if (process.env.MIDTRANS_ENV !== 'sandbox' || !KEY.startsWith('SB-') || !SNAP.includes('sandbox') || !API.includes('sandbox')) {
  console.error('Berhenti: probe hanya untuk Midtrans Sandbox (MIDTRANS_ENV=sandbox, key berawalan SB-, origin sandbox).');
  process.exit(2);
}

const client = createMidtransClient({
  snapOrigin: SNAP, apiOrigin: API, serverKey: KEY,
  signatureSecretKey: process.env.MIDTRANS_SIGNATURE_SECRET_KEY || '',
  enabledPayments: [METHOD], notificationUrl: process.env.MIDTRANS_NOTIFICATION_URL || null, nodeEnv: 'development'
});

const auth = `Basic ${Buffer.from(`${KEY}:`).toString('base64')}`;
const mysqlUtcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const shortId = (id) => `${id.slice(0, 8)}…(${crypto.createHash('sha256').update(id).digest('hex').slice(0, 6)})`;
const report = { generated_at: new Date().toISOString(), method: METHOD, scenarios: [] };

async function raw(method, base, p, body) {
  const res = await fetch(`${base}${p}`, {
    method, headers: { accept: 'application/json', 'content-type': 'application/json', authorization: auth },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch { /* bukan JSON */ }
  return { http: res.status, json };
}
const summarizeStatus = (r) => !r || !r.found
  ? { found: false }
  : { found: true, transaction_status: r.raw.transaction_status, fraud_status: r.raw.fraud_status ?? null,
      status_code: r.raw.status_code, payment_type: r.raw.payment_type ?? null, has_va: Array.isArray(r.raw.va_numbers) };
const summarizeClose = (c) => ({
  statusVerified: c.statusVerified, session_proof: c.sessionProof ? c.sessionProof.state : null,
  errorCode: c.errorCode ?? null, status: summarizeStatus(c)
});

async function newSession(tag) {
  const orderId = `PROBE-${tag}-${crypto.randomBytes(5).toString('hex')}`;
  const { token, redirectUrl } = await client.createCheckout({
    orderId, grossAmount: AMOUNT, startTimeMysqlUtc: mysqlUtcNow(), durationMinutes: 10
  });
  return { orderId, token, redirectUrl };
}

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q) => (await rl.question(`\n${q} `)).trim();

  // S1: tutup SEBELUM metode dipilih (pembanding; diharapkan CANCELLED).
  {
    const s = await newSession('S1');
    const close = await client.closeCheckout({ orderId: s.orderId, checkoutToken: s.token });
    const again = await raw('POST', SNAP, `/snap/v1/transactions/${encodeURIComponent(s.token)}/cancel`, {});
    report.scenarios.push({
      id: 'S1', desc: 'tutup sebelum pemilihan metode', order: shortId(s.orderId),
      close: summarizeClose(close), repeat_snap_cancel: { http: again.http, error_messages: again.json && again.json.error_messages || null }
    });
    console.log('S1 selesai.');
  }

  // S2: tutup SESUDAH metode dipilih tetapi belum dibayar. Diulang sekali bila VA terlanjur dibayar.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const s = await newSession('S2');
    console.log('\n=== S2: sesudah pemilihan metode ===');
    console.log('Buka URL ini di browser, pilih metode BCA Virtual Account lalu lanjut sampai muncul nomor VA (JANGAN bayar dulu):');
    console.log(s.redirectUrl);
    await ask('Tekan Enter jika halaman sudah menampilkan nomor VA...');
    const before = summarizeStatus(await client.queryStatus(s.orderId));
    if (!before.found || before.transaction_status !== 'pending') {
      console.log(`\nS2 TIDAK VALID: status sebelum penutupan = ${before.found ? before.transaction_status : 'belum ada transaksi'} (harus pending).`);
      console.log('Artinya VA belum dibuat atau sudah terbayar. Ulangi dan JANGAN bayar sebelum Enter berikutnya.');
      report.scenarios.push({ id: 'S2', valid: false, attempt, order: shortId(s.orderId), status_before_close: before });
      continue;
    }
    const close = await client.closeCheckout({ orderId: s.orderId, checkoutToken: s.token });
    const snapAgain = await raw('POST', SNAP, `/snap/v1/transactions/${encodeURIComponent(s.token)}/cancel`, {});
    const coreAgain = await raw('POST', API, `/v2/${encodeURIComponent(s.orderId)}/cancel`, {});
    const after = summarizeStatus(await client.queryStatus(s.orderId));
    const sc = {
      id: 'S2', valid: true, attempt, desc: 'tutup sesudah pemilihan metode, belum bayar', order: shortId(s.orderId),
      status_before_close: before, close: summarizeClose(close),
      raw_snap_cancel: { http: snapAgain.http, error_messages: snapAgain.json && snapAgain.json.error_messages || null,
        has_canceled_at: !!(snapAgain.json && snapAgain.json.canceled_at) },
      raw_core_cancel: { http: coreAgain.http, status_code: coreAgain.json && coreAgain.json.status_code || null,
        transaction_status: coreAgain.json && coreAgain.json.transaction_status || null },
      status_after_close: after
    };
    console.log('\nSekarang coba BAYAR VA tadi lewat simulator Sandbox (https://simulator.sandbox.midtrans.com/ → BCA VA)');
    console.log('atau muat ulang halaman checkout dan coba lanjutkan. Catat apakah masih bisa dibayar.');
    sc.operator_observation = {
      payment_attempt_after_close: await ask('Hasil bayar setelah ditutup? (ditolak / berhasil / tidak-dicoba):'),
      checkout_page_after_close: await ask('Halaman checkout setelah ditutup? (error-expired / masih-bisa-dipakai / tidak-dicek):')
    };
    await new Promise((r) => setTimeout(r, 4000));
    sc.status_after_payment_attempt = summarizeStatus(await client.queryStatus(s.orderId));
    report.scenarios.push(sc);
    break;
  }

  // S3: bayar dulu (settlement), lalu tutup: adapter harus mengembalikan fakta sukses, bukan cancel.
  {
    const s = await newSession('S3');
    console.log('\n=== S3: bayar lalu tutup ===');
    console.log('Buka URL, pilih BCA VA, lalu BAYAR lewat simulator Sandbox sampai berhasil:');
    console.log(s.redirectUrl);
    await ask('Tekan Enter setelah simulator menampilkan pembayaran berhasil...');
    const before = summarizeStatus(await client.queryStatus(s.orderId));
    const close = await client.closeCheckout({ orderId: s.orderId, checkoutToken: s.token });
    report.scenarios.push({
      id: 'S3', desc: 'tutup setelah settlement', order: shortId(s.orderId),
      status_before_close: before, close: summarizeClose(close)
    });
  }
  rl.close();
  const dir = path.join(ROOT, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'sandbox-closure-report.json');
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nLaporan tersanitasi: ${file}\nTempel isi file itu ke chat (tanpa key/URL).`);
}

main().catch((err) => {
  console.error('Probe gagal:', err && err.code ? `${err.code}: ${err.message}` : (err && err.message) || err);
  process.exit(1);
});
