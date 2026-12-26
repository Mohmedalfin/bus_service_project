// Data uji BookingStatus (PRD-05 §6).
export function makeBooking(overrides = {}) {
  return {
    id: 'b0000000-0000-4000-8000-000000000001', status: 'PENDING_PAYMENT', issuance_status: 'NOT_REQUESTED',
    schedule_id: 'a0000000-0000-4000-8000-000000000010', seat_count: 2, unit_price: 350000, total_amount: 700000, currency: 'IDR',
    held_at: '2026-12-30T10:00:00Z', expires_at: '2026-12-30T10:15:00Z', confirmed_at: null, close_reason: null, exception_reason: null,
    created_at: '2026-12-30T10:00:00Z', updated_at: '2026-12-30T10:00:00Z',
    ...overrides
  };
}
