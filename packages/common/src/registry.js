// Non-secret service registry (PRD-03 / IMP-00 §6.1). Used by config validation,
// tests and smoke tooling. It is NOT a runtime authorization allowlist (PRD-05/06).
export const SERVICES = Object.freeze(
  [
    { id: 'api-gateway', port: 3000, type: 'infrastructure', database: null },
    { id: 'auth-service', port: 3001, type: 'stateless', database: null },
    { id: 'user-service', port: 3002, type: 'persistence', database: 'user_db' },
    { id: 'transport-service', port: 3003, type: 'persistence', database: 'transport_db' },
    { id: 'booking-service', port: 3004, type: 'persistence', database: 'booking_db' },
    { id: 'payment-service', port: 3005, type: 'persistence', database: 'payment_db' },
    { id: 'ticket-service', port: 3006, type: 'persistence', database: 'ticket_db' },
    { id: 'ticket-validation-service', port: 3007, type: 'stateless', database: null },
    { id: 'aggregation-service', port: 3008, type: 'aggregation', database: null },
  ].map((s) => Object.freeze(s)),
);

export function getService(id) {
  const service = SERVICES.find((s) => s.id === id);
  if (!service) throw new Error(`Unknown service id: ${id}`);
  return service;
}
