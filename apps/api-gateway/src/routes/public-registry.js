const { UUID_V4_REGEX } = require('@travel-booking/shared-utils');

const BODY_CAP = Object.freeze({
  NONE: 0,
  AUTH: 8 * 1024,
  DEFAULT: 64 * 1024,
  LAYOUT: 256 * 1024
});

// Complete 48-route public registry derived strictly from PRD-05.
const RAW_PUBLIC_ROUTES = [
  ['PUB-01', 'POST', '/api/v1/auth/register', 'auth-service', 'GUEST', 'register', 'KEY', BODY_CAP.AUTH, 'command', true],
  ['PUB-02', 'POST', '/api/v1/auth/login', 'auth-service', 'GUEST', 'login', null, BODY_CAP.AUTH, 'command', true],
  ['PUB-03', 'GET', '/api/v1/users/me', 'user-service', 'AUTHENTICATED', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-04', 'PATCH', '/api/v1/users/me', 'user-service', 'AUTHENTICATED', 'profile_mutation', null, BODY_CAP.DEFAULT, 'command', true],
  ['PUB-05', 'POST', '/api/v1/admin/users/operators', 'user-service', 'ADMIN', 'admin_mutation', 'KEY', BODY_CAP.AUTH, 'command', true],
  ['PUB-06', 'GET', '/api/v1/admin/users/operators', 'user-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-07', 'PATCH', '/api/v1/admin/users/operators/:id/status', 'user-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', true],
  ['PUB-08', 'POST', '/api/v1/admin/fleets', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.LAYOUT, 'command', false],
  ['PUB-09', 'GET', '/api/v1/admin/fleets', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-10', 'GET', '/api/v1/admin/fleets/:id', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-11', 'PATCH', '/api/v1/admin/fleets/:id', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-12', 'PUT', '/api/v1/admin/fleets/:id/layout', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.LAYOUT, 'command', false],
  ['PUB-13', 'POST', '/api/v1/admin/routes', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-14', 'GET', '/api/v1/admin/routes', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-15', 'GET', '/api/v1/admin/routes/:id', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-16', 'PATCH', '/api/v1/admin/routes/:id', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-17', 'POST', '/api/v1/admin/schedules', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-18', 'GET', '/api/v1/admin/schedules', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-19', 'GET', '/api/v1/admin/schedules/:id', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', false],
  ['PUB-20', 'PATCH', '/api/v1/admin/schedules/:id', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-21', 'POST', '/api/v1/admin/schedules/:id/publish', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-22', 'POST', '/api/v1/admin/schedules/:id/cancel', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', false],
  ['PUB-23', 'GET', '/api/v1/admin/schedules/:id/operators', 'transport-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-24', 'PUT', '/api/v1/admin/schedules/:id/operators/:operator_id', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.DEFAULT, 'command', true],
  ['PUB-25', 'DELETE', '/api/v1/admin/schedules/:id/operators/:operator_id', 'transport-service', 'ADMIN', 'admin_mutation', null, BODY_CAP.NONE, 'command', true],
  ['PUB-26', 'GET', '/api/v1/trips', 'aggregation-service', 'OPTIONAL', 'search', null, BODY_CAP.NONE, 'read', false],
  ['PUB-27', 'GET', '/api/v1/trips/:schedule_id', 'aggregation-service', 'OPTIONAL', 'search', null, BODY_CAP.NONE, 'read', false],
  ['PUB-28', 'GET', '/api/v1/trips/:schedule_id/seats', 'aggregation-service', 'OPTIONAL', 'search', null, BODY_CAP.NONE, 'read', false],
  ['PUB-29', 'POST', '/api/v1/bookings', 'booking-service', 'CUSTOMER', 'booking_create', 'KEY', BODY_CAP.DEFAULT, 'command', true],
  ['PUB-30', 'GET', '/api/v1/bookings/:booking_id/status', 'booking-service', 'CUSTOMER_OR_ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-31', 'POST', '/api/v1/bookings/:booking_id/cancel', 'booking-service', 'CUSTOMER', 'booking_cancel', null, BODY_CAP.DEFAULT, 'command', true],
  ['PUB-32', 'POST', '/api/v1/bookings/:booking_id/payment', 'payment-service', 'CUSTOMER', 'payment_init', null, BODY_CAP.DEFAULT, 'payment', true],
  ['PUB-33', 'GET', '/api/v1/bookings/:booking_id/payment', 'payment-service', 'CUSTOMER', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-34', 'GET', '/api/v1/admin/payments', 'payment-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-35', 'GET', '/api/v1/admin/payments/:payment_id', 'payment-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-36', 'GET', '/api/v1/admin/payment-cases', 'payment-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-37', 'GET', '/api/v1/admin/payment-cases/:case_id', 'payment-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-38', 'POST', '/api/v1/webhooks/midtrans', 'payment-service', 'PROVIDER', 'webhook', null, BODY_CAP.DEFAULT, 'payment', false],
  ['PUB-39', 'GET', '/api/v1/bookings/:booking_id/tickets', 'ticket-service', 'CUSTOMER', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-40', 'GET', '/api/v1/tickets/:ticket_id', 'ticket-service', 'CUSTOMER', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-41', 'POST', '/api/v1/operator/tickets/validate', 'ticket-validation-service', 'OPERATOR', 'scan', null, BODY_CAP.DEFAULT, 'read', true],
  ['PUB-42', 'POST', '/api/v1/operator/tickets/check-in', 'ticket-validation-service', 'OPERATOR', 'scan', 'UUID_V4', BODY_CAP.DEFAULT, 'command', true],
  ['PUB-43', 'GET', '/api/v1/bookings', 'aggregation-service', 'CUSTOMER', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-44', 'GET', '/api/v1/bookings/:booking_id', 'aggregation-service', 'CUSTOMER_OR_ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-45', 'GET', '/api/v1/admin/bookings', 'aggregation-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-46', 'GET', '/api/v1/admin/dashboard', 'aggregation-service', 'ADMIN', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-47', 'GET', '/api/v1/operator/schedules/:schedule_id/manifest', 'aggregation-service', 'OPERATOR', 'protected_read', null, BODY_CAP.NONE, 'read', true],
  ['PUB-48', 'GET', '/api/v1/operator/schedules', 'transport-service', 'OPERATOR', 'protected_read', null, BODY_CAP.NONE, 'read', true]
];

function compileRoute(tuple) {
  const [id, method, pathTemplate, owner, authPolicy, rateBucket, idempotencyKey, bodyCapBytes, timeoutClass, sensitiveResponse] = tuple;
  const segments = pathTemplate.split('/').slice(1);
  return Object.freeze({
    id,
    method,
    path: pathTemplate,
    segments: Object.freeze(segments),
    owner,
    authPolicy,
    rateBucket,
    idempotencyKey,
    bodyCapBytes,
    timeoutClass,
    sensitiveResponse
  });
}

const PUBLIC_ROUTES = Object.freeze(RAW_PUBLIC_ROUTES.map(compileRoute));

function matchPathTemplate(routeSegments, pathSegments) {
  if (routeSegments.length !== pathSegments.length) {
    return null;
  }
  const params = Object.create(null);
  for (let i = 0; i < routeSegments.length; i += 1) {
    const pattern = routeSegments[i];
    const actual = pathSegments[i];
    if (pattern.startsWith(':')) {
      if (actual.length === 0) {
        return null;
      }
      params[pattern.slice(1)] = actual;
    } else if (pattern !== actual) {
      return null;
    }
  }
  return params;
}

function matchPublicRoute(method, pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || (pathname.length > 1 && pathname.endsWith('/'))) {
    return { status: 'NOT_FOUND' };
  }
  const pathSegments = pathname.split('/').slice(1);
  const pathMatches = [];

  for (const route of PUBLIC_ROUTES) {
    const params = matchPathTemplate(route.segments, pathSegments);
    if (params) {
      pathMatches.push({ route, params });
    }
  }

  if (pathMatches.length === 0) {
    return { status: 'NOT_FOUND' };
  }

  const exact = pathMatches.find((m) => m.route.method === method);
  if (!exact) {
    return {
      status: 'METHOD_NOT_ALLOWED',
      allowedMethods: pathMatches.map((m) => m.route.method)
    };
  }

  // Validate all matched UUID path parameters strictly before forwarding.
  for (const [paramName, paramValue] of Object.entries(exact.params)) {
    if (!UUID_V4_REGEX.test(paramValue)) {
      return {
        status: 'INVALID_ID',
        paramName
      };
    }
  }

  return {
    status: 'MATCHED',
    route: exact.route,
    params: exact.params
  };
}

module.exports = {
  BODY_CAP,
  PUBLIC_ROUTES,
  matchPublicRoute
};
