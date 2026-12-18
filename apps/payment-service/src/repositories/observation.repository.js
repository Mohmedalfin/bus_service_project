const crypto = require('node:crypto');

const OBS_COLUMNS = [
  'id',
  'payment_id',
  'provider_order_id',
  'observation_key',
  'source',
  'verification_result',
  'provider_status',
  'provider_transaction_id',
  'observed_amount',
  'observed_currency',
  'observed_paid_at',
  'accepted_fact_version',
  'result_code',
  'evidence',
  'observed_at'
].join(', ');

async function findByKey(conn, observationKey) {
  const [rows] = await conn.execute(`SELECT ${OBS_COLUMNS} FROM provider_observations WHERE observation_key = ?`, [observationKey]);
  return rows[0] || null;
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${OBS_COLUMNS} FROM provider_observations WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findLatestAcceptedByPayment(conn, paymentId) {
  const [rows] = await conn.execute(
    `SELECT ${OBS_COLUMNS}
     FROM provider_observations
     WHERE payment_id = ? AND accepted_fact_version IS NOT NULL
     ORDER BY accepted_fact_version DESC
     LIMIT 1`,
    [paymentId]
  );
  return rows[0] || null;
}

async function insertObservation(conn, {
  id = crypto.randomUUID(),
  paymentId = null,
  providerOrderId,
  observationKey,
  source,
  verificationResult,
  providerStatus = null,
  providerTransactionId = null,
  observedAmount = null,
  observedCurrency = null,
  observedPaidAt = null,
  acceptedFactVersion = null,
  resultCode,
  evidence,
  observedAt
}) {
  await conn.execute(
    `INSERT INTO provider_observations
      (id, payment_id, provider_order_id, observation_key, source, verification_result,
       provider_status, provider_transaction_id, observed_amount, observed_currency,
       observed_paid_at, accepted_fact_version, result_code, evidence, observed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      paymentId,
      providerOrderId,
      observationKey,
      source,
      verificationResult,
      providerStatus,
      providerTransactionId,
      observedAmount,
      observedCurrency,
      observedPaidAt,
      acceptedFactVersion === null ? null : String(acceptedFactVersion),
      resultCode,
      JSON.stringify(evidence),
      observedAt
    ]
  );
  return findById(conn, id);
}

module.exports = {
  findByKey,
  findById,
  findLatestAcceptedByPayment,
  insertObservation
};
