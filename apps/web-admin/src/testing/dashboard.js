import { jsonResponse } from '@travel-booking/ui/testing';

const FIELDS = {
  booking: ['booking_created', 'booking_confirmed', 'booking_status_breakdown'],
  transport: ['schedules_departure', 'schedules_cancelled', 'seats_sold'],
  payment: ['payment_gross_idr', 'payment_success_time_unknown', 'payment_cases_new', 'payment_cases_open'],
  ticket: ['tickets_issued', 'checkins']
};
const BREAKDOWN = { CREATING: 0, PENDING_PAYMENT: 0, CONFIRMING: 0, CLOSING: 0, CONFIRMED: 0, EXPIRED: 0, CANCELLED: 0, FAILED: 0, PAYMENT_EXCEPTION: 0 };

// Jawaban PUB-46. `metrics` mengisi angka selain nol; `down` adalah pemilik data yang sedang gagal.
export function dashboardData({ metrics = {}, down = [] } = {}) {
  const values = Object.fromEntries(Object.values(FIELDS).flat().map((key) => [key, metrics[key] || 0]));
  values.booking_status_breakdown = { ...BREAKDOWN, ...metrics.booking_status_breakdown };
  for (const owner of down) {
    for (const key of FIELDS[owner]) { values[key] = null; }
  }
  const sources = Object.fromEntries(Object.keys(FIELDS).map((owner) => [owner, { status: down.includes(owner) ? 'UNAVAILABLE' : 'OK' }]));
  return jsonResponse(200, { data: { period: {}, metrics: values, partial: down.length > 0 }, meta: { sources } });
}
