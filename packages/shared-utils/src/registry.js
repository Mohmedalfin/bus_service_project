const SERVICE_REGISTRY = Object.freeze([
  Object.freeze({
    id: 'api-gateway',
    dir: 'apps/api-gateway',
    port: 3000,
    type: 'infrastructure',
    ownerDb: null,
    activationPhase: 2
  }),
  Object.freeze({
    id: 'auth-service',
    dir: 'apps/auth-service',
    port: 3001,
    type: 'stateless',
    ownerDb: null,
    activationPhase: 3
  }),
  Object.freeze({
    id: 'user-service',
    dir: 'apps/user-service',
    port: 3002,
    type: 'persistence',
    ownerDb: 'user_db',
    activationPhase: 3
  }),
  Object.freeze({
    id: 'transport-service',
    dir: 'apps/transport-service',
    port: 3003,
    type: 'persistence',
    ownerDb: 'transport_db',
    activationPhase: 4
  }),
  Object.freeze({
    id: 'booking-service',
    dir: 'apps/booking-service',
    port: 3004,
    type: 'persistence',
    ownerDb: 'booking_db',
    activationPhase: 5
  }),
  Object.freeze({
    id: 'payment-service',
    dir: 'apps/payment-service',
    port: 3005,
    type: 'persistence',
    ownerDb: 'payment_db',
    activationPhase: 6
  }),
  Object.freeze({
    id: 'ticket-service',
    dir: 'apps/ticket-service',
    port: 3006,
    type: 'persistence',
    ownerDb: 'ticket_db',
    activationPhase: 7
  }),
  Object.freeze({
    id: 'ticket-validation-service',
    dir: 'apps/ticket-validation-service',
    port: 3007,
    type: 'stateless',
    ownerDb: null,
    activationPhase: 7
  }),
  Object.freeze({
    id: 'aggregation-service',
    dir: 'apps/aggregation-service',
    port: 3008,
    type: 'aggregation',
    ownerDb: null,
    activationPhase: 8
  })
]);

module.exports = { SERVICE_REGISTRY };
