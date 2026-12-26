// Data uji bentuk Trip / SeatPublic sesuai PRD-05 §6.
export function makeTrip(overrides = {}) {
  return {
    schedule_id: 'a0000000-0000-4000-8000-000000000010', route_id: 'r1', fleet_id: 'f1',
    origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Terminal Purabaya', dropping_point: 'Terminal Pulo Gebang',
    fleet_code: 'BUS-001', fleet_name: 'Executive Bus 01', vehicle_type: 'BUS',
    departure_at: '2026-12-30T10:00:00.000Z', arrival_at: '2026-12-30T22:00:00.000Z',
    unit_price: 350000, currency: 'IDR', capacity: 30, available_seats: 18, bookable: true, status: 'PUBLISHED',
    ...overrides
  };
}

export function makeSeats(labels = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'], taken = []) {
  return labels.map((seat_label, i) => ({
    schedule_seat_id: `s-${seat_label}`, seat_label, sort_order: i + 1,
    availability: taken.includes(seat_label) ? 'UNAVAILABLE' : 'AVAILABLE'
  }));
}
