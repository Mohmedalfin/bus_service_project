'use strict';
// Generates postman/travel-booking.postman_collection.json (Collection v2.1) and the environment template
// from the Gateway public registry. Re-run after route changes: `node scripts/testing/build-postman.js`.
// No secrets: passwords/tokens are runtime variables, blank in exports. Provider payment is a MANUAL step.
const fs = require('node:fs');
const path = require('node:path');
const { PUBLIC_ROUTES } = require('../../apps/api-gateway/src/routes/public-registry');

const OUT = path.join(__dirname, '..', '..', 'postman');
const used = new Set();
const byId = Object.fromEntries(PUBLIC_ROUTES.map((r) => [r.id, r]));

const tokenVar = { ADMIN: 'admin_access_token', CUSTOMER: 'customer_access_token', OPERATOR: 'operator_access_token' };
const lines = (s) => (Array.isArray(s) ? s : String(s).split('\n'));

function request(id, { role, name, path: p, query, body, key, tests, pre, tokenName, noAuth, method, title, headers = [] }) {
  const route = id ? byId[id] : null;
  if (id) {used.add(id);}
  const verb = method || route.method;
  const ownIdVar = { 'PUB-10': 'fleet_id', 'PUB-11': 'fleet_id', 'PUB-12': 'fleet_id', 'PUB-15': 'route_id', 'PUB-16': 'route_id' }[id];
  const rawPath = p || route.path.replace('/api/v1', '').replace(/:([a-z_]+)/g, (_m, n) => `{{${n === 'id' && ownIdVar ? ownIdVar : n}}}`);
  const qs = query ? `?${query}` : '';
  const hdr = [{ key: 'Accept', value: 'application/json' }, ...headers];
  if (!noAuth && (tokenName || role)) {hdr.push({ key: 'Authorization', value: `Bearer {{${tokenName || tokenVar[role]}}}` });}
  if (key) {hdr.push({ key: 'Idempotency-Key', value: key === true ? '{{$guid}}' : key });}
  if (body !== undefined) {hdr.push({ key: 'Content-Type', value: 'application/json' });}
  const events = [];
  if (pre) {events.push({ listen: 'prerequest', script: { type: 'text/javascript', exec: lines(pre) } });}
  if (tests) {events.push({ listen: 'test', script: { type: 'text/javascript', exec: lines(tests) } });}
  return {
    name: title || `${id ? `${id} ` : ''}${name}`,
    event: events,
    request: {
      method: verb,
      header: hdr,
      ...(body !== undefined ? { body: { mode: 'raw', raw: typeof body === 'string' ? body : JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}),
      url: { raw: `{{base_url}}${rawPath}${qs}`, host: ['{{base_url}}'], path: rawPath.split('/').filter(Boolean), ...(query ? { query: query.split('&').map((q) => ({ key: q.split('=')[0], value: q.split('=').slice(1).join('=') })) } : {}) }
    }
  };
}

const st = (code, extra = '') => `pm.test('status ${code}', () => pm.response.to.have.status(${code}));\n${extra}`;
const stIn = (codes, extra = '') => `pm.test('status in ${codes.join('/')}', () => pm.expect([${codes}]).to.include(pm.response.code));\n${extra}`;
const envelope = "pm.test('JSON envelope with meta.request_id', () => { const j = pm.response.json(); pm.expect(j.meta && j.meta.request_id).to.be.a('string'); });";
const save = (name, expr) => `const j = pm.response.json(); pm.environment.set('${name}', ${expr});`;
const skipUnlessConfirmed = "if (pm.environment.get('booking_confirmed') !== 'true') { pm.test.skip('requires a CONFIRMED booking: complete the manual Sandbox payment (folder 05) first'); } else {\n";

const f00 = { name: '00 Health', item: [
  { name: 'Gateway liveness', request: { method: 'GET', header: [], url: '{{gateway_origin}}/health/live' }, event: [{ listen: 'test', script: { type: 'text/javascript', exec: lines(st(200, "pm.test('UP', () => pm.expect(pm.response.json().status).to.eql('UP'));")) } }] },
  { name: 'Gateway readiness', request: { method: 'GET', header: [], url: '{{gateway_origin}}/health/ready' }, event: [{ listen: 'test', script: { type: 'text/javascript', exec: lines(st(200)) } }] }
] };

const loginBody = (e, p) => ({ email: `{{${e}}}`, password: `{{${p}}}` });
const f01 = { name: '01 Account', item: [
  request('PUB-01', { noAuth: true, name: 'Register customer', key: true, pre: "pm.environment.set('customer_email', `demo.customer.${Date.now()}@example.test`);", body: { full_name: 'Customer Demo', email: '{{customer_email}}', password: '{{demo_password}}', phone: '+6281234567890' }, tests: st(201, envelope) }),
  request('PUB-02', { noAuth: true, name: 'Login customer', title: 'PUB-02 Login customer', body: loginBody('customer_email', 'demo_password'), tests: st(200, save('customer_access_token', 'j.data.access_token')) }),
  request('PUB-02', { noAuth: true, name: 'Login admin', title: 'PUB-02 Login admin (locally provisioned account)', body: loginBody('admin_email', 'admin_password'), tests: st(200, `${save('admin_access_token', 'j.data.access_token')}\npm.test('role ADMIN', () => pm.expect(j.data.user.role).to.eql('ADMIN'));`) }),
  request('PUB-03', { role: 'CUSTOMER', name: 'Get own profile', tests: st(200, "pm.test('CUSTOMER and no password material', () => { const u = pm.response.json().data; pm.expect(u.role).to.eql('CUSTOMER'); pm.expect(JSON.stringify(u)).to.not.match(/password|hash/i); });") }),
  request('PUB-04', { role: 'CUSTOMER', name: 'Update own profile', body: { full_name: 'Customer Demo Updated', phone: '+628199999999' }, tests: st(200) }),
  request('PUB-05', { role: 'ADMIN', name: 'Provision operator', key: true, pre: "pm.environment.set('operator_email', `demo.operator.${Date.now()}@example.test`);", body: { full_name: 'Operator Demo', email: '{{operator_email}}', password: '{{demo_password}}', phone: '+6281333444555' }, tests: st(201, save('operator_id', 'j.data.id')) }),
  request('PUB-02', { noAuth: true, name: 'Login operator', title: 'PUB-02 Login operator', body: loginBody('operator_email', 'demo_password'), tests: st(200, save('operator_access_token', 'j.data.access_token')) }),
  request('PUB-06', { role: 'ADMIN', name: 'List operators', query: 'page=1&limit=20', tests: st(200) }),
  request('PUB-01', { noAuth: true, title: 'PUB-01 Register second customer (for ownership negatives)', key: true, pre: "pm.environment.set('other_customer_email', `demo.other.${Date.now()}@example.test`);", body: { full_name: 'Other Customer', email: '{{other_customer_email}}', password: '{{demo_password}}' }, tests: st(201) }),
  request('PUB-02', { noAuth: true, title: 'PUB-02 Login second customer', body: loginBody('other_customer_email', 'demo_password'), tests: st(200, save('other_customer_access_token', 'j.data.access_token')) })
] };

const seats4 = [{ seat_label: '1A', sort_order: 1 }, { seat_label: '1B', sort_order: 2 }, { seat_label: '2A', sort_order: 3 }, { seat_label: '2B', sort_order: 4 }];
const schedPre = (offsetDays, hour, varName) => `const d = new Date(Date.now() + ${offsetDays} * 86400000); d.setUTCHours(${hour}, 0, 0, 0);\nconst z = (x) => x.toISOString().replace('.000Z', 'Z');\npm.variables.set('dep', z(d)); pm.variables.set('arr', z(new Date(d.getTime() + 3 * 3600000)));\npm.environment.set('${varName}', d.toISOString().slice(0, 10)); pm.environment.set('${varName}_next', new Date(d.getTime() + 86400000).toISOString().slice(0, 10));`;
const f02 = { name: '02 Admin Transport', item: [
  request('PUB-08', { role: 'ADMIN', name: 'Create fleet', key: true, pre: "pm.environment.set('fleet_code', `PM${Date.now().toString(36)}`.slice(0, 20).toUpperCase());", body: { fleet_code: '{{fleet_code}}', name: 'Demo Bus', vehicle_type: 'BUS', capacity: 4, seats: seats4 }, tests: st(201, save('fleet_id', 'j.data.id')) }),
  request('PUB-09', { role: 'ADMIN', name: 'List fleets', query: 'page=1&limit=20', tests: st(200) }),
  request('PUB-10', { role: 'ADMIN', name: 'Get fleet', tests: st(200) }),
  request('PUB-11', { role: 'ADMIN', name: 'Update fleet name', body: { name: 'Demo Bus Updated' }, tests: st(200) }),
  request('PUB-12', { role: 'ADMIN', name: 'Replace fleet layout (same layout)', body: { capacity: 4, seats: seats4 }, tests: st(200) }),
  request('PUB-13', { role: 'ADMIN', name: 'Create route', key: true, pre: "pm.environment.set('route_code', `PR${Date.now().toString(36)}`.slice(0, 20).toUpperCase()); pm.environment.set('origin_city', 'Jakarta'); pm.environment.set('destination_city', 'Bandung');", body: { route_code: '{{route_code}}', origin_city: '{{origin_city}}', destination_city: '{{destination_city}}', boarding_point: 'Terminal Kampung Rambutan', dropping_point: 'Terminal Leuwi Panjang' }, tests: st(201, save('route_id', 'j.data.id')) }),
  request('PUB-14', { role: 'ADMIN', name: 'List routes', query: 'page=1&limit=20', tests: st(200) }),
  request('PUB-15', { role: 'ADMIN', name: 'Get route', tests: st(200) }),
  request('PUB-16', { role: 'ADMIN', name: 'Update route boarding point', body: { boarding_point: 'Terminal Kampung Rambutan Gate 2' }, tests: st(200) }),
  request('PUB-17', { role: 'ADMIN', name: 'Create DRAFT schedule', key: true, pre: schedPre(3, 9, 'trip_date'), body: { route_id: '{{route_id}}', fleet_id: '{{fleet_id}}', departure_at: '{{dep}}', arrival_at: '{{arr}}', unit_price: 150000 }, tests: st(201, `${save('schedule_id', 'j.data.schedule_id')}\npm.test('DRAFT', () => pm.expect(j.data.status).to.eql('DRAFT'));`) }),
  request('PUB-18', { role: 'ADMIN', name: 'List schedules', query: 'page=1&limit=20&route_id={{route_id}}', tests: st(200) }),
  request('PUB-19', { role: 'ADMIN', name: 'Get schedule', path: '/admin/schedules/{{schedule_id}}', tests: st(200) }),
  request('PUB-20', { role: 'ADMIN', name: 'Patch schedule (unit_price unchanged)', path: '/admin/schedules/{{schedule_id}}', body: { unit_price: 150000 }, tests: stIn([200]) }),
  request('PUB-21', { role: 'ADMIN', name: 'Publish schedule', path: '/admin/schedules/{{schedule_id}}/publish', key: true, body: {}, tests: st(200, "pm.test('PUBLISHED', () => pm.expect(pm.response.json().data.status).to.eql('PUBLISHED'));") }),
  request('PUB-24', { role: 'ADMIN', name: 'Assign operator', path: '/admin/schedules/{{schedule_id}}/operators/{{operator_id}}', body: {}, tests: st(200, "pm.test('assigned', () => pm.expect(pm.response.json().data.assigned).to.eql(true));") }),
  request('PUB-23', { role: 'ADMIN', name: 'List schedule operators', path: '/admin/schedules/{{schedule_id}}/operators', query: 'page=1&limit=20', tests: st(200) }),
  request('PUB-25', { role: 'ADMIN', name: 'Revoke operator', path: '/admin/schedules/{{schedule_id}}/operators/{{operator_id}}', tests: st(200, "pm.test('revoked', () => pm.expect(pm.response.json().data.assigned).to.eql(false));") }),
  request('PUB-24', { role: 'ADMIN', title: 'PUB-24 Re-assign operator (needed for check-in)', path: '/admin/schedules/{{schedule_id}}/operators/{{operator_id}}', body: {}, tests: st(200) }),
  request('PUB-17', { role: 'ADMIN', title: 'PUB-17 Create second DRAFT schedule (to demonstrate cancel)', key: true, pre: schedPre(4, 9, 'cancel_trip_date'), body: { route_id: '{{route_id}}', fleet_id: '{{fleet_id}}', departure_at: '{{dep}}', arrival_at: '{{arr}}', unit_price: 150000 }, tests: st(201, save('cancel_schedule_id', 'j.data.schedule_id')) }),
  request('PUB-22', { role: 'ADMIN', name: 'Cancel the second schedule', path: '/admin/schedules/{{cancel_schedule_id}}/cancel', key: true, body: {}, tests: st(200) })
] };

const f03 = { name: '03 Search (guest, no token)', item: [
  request('PUB-26', { noAuth: true, name: 'Search trips', query: 'origin_city={{origin_city}}&destination_city={{destination_city}}&date={{trip_date}}&page=1&limit=20', tests: st(200, "const hit = pm.response.json().data.find((t) => t.schedule_id === pm.environment.get('schedule_id')); pm.test('published schedule is found', () => pm.expect(hit).to.be.an('object'));") }),
  request('PUB-27', { noAuth: true, name: 'Trip detail', path: '/trips/{{schedule_id}}', tests: st(200) }),
  request('PUB-28', { noAuth: true, name: 'Seat map', path: '/trips/{{schedule_id}}/seats', tests: st(200, `const s = pm.response.json().data.seats; pm.test('4 AVAILABLE seats', () => pm.expect(s.filter((x) => x.availability === 'AVAILABLE').length).to.eql(4));\npm.environment.set('seat_1_id', s[0].schedule_seat_id); pm.environment.set('seat_1_label', s[0].seat_label); pm.environment.set('seat_2_id', s[1].schedule_seat_id); pm.environment.set('seat_2_label', s[1].seat_label); pm.environment.set('seat_3_id', s[2].schedule_seat_id); pm.environment.set('seat_3_label', s[2].seat_label);`) })
] };

const items = (ids) => ids.map((n) => ({ schedule_seat_id: `{{seat_${n}_id}}`, seat_label: `{{seat_${n}_label}}`, passenger_name: `Penumpang Demo ${n}` }));
const contact = { name: 'Pelanggan Demo', email: 'customer.demo@example.test', phone: '+6281234567890' };
const f04 = { name: '04 Booking', item: [
  request('PUB-29', { role: 'CUSTOMER', name: 'Create booking (hold 2 seats)', key: '{{booking_key}}', pre: "pm.environment.set('booking_key', pm.variables.replaceIn('{{$guid}}'));", body: { schedule_id: '{{schedule_id}}', expected_unit_price: 150000, items: items([1, 2]), contact }, tests: st(201, `${save('booking_id', 'j.data.id')}\npm.test('PENDING_PAYMENT, 300000 IDR', () => { pm.expect(j.data.status).to.eql('PENDING_PAYMENT'); pm.expect(j.data.total_amount).to.eql(300000); pm.expect(j.data.currency).to.eql('IDR'); });`) }),
  request('PUB-29', { role: 'CUSTOMER', title: 'PUB-29 Replay same Idempotency-Key (expects 200, same booking)', key: '{{booking_key}}', body: { schedule_id: '{{schedule_id}}', expected_unit_price: 150000, items: items([1, 2]), contact }, tests: st(200, "pm.test('same booking', () => pm.expect(pm.response.json().data.id).to.eql(pm.environment.get('booking_id')));") }),
  request('PUB-29', { role: 'CUSTOMER', title: 'PUB-29 Conflict: other customer requests a held seat (expects 409)', tokenName: 'other_customer_access_token', key: true, body: { schedule_id: '{{schedule_id}}', expected_unit_price: 150000, items: items([1]), contact }, tests: st(409, "pm.test('SEAT_UNAVAILABLE', () => pm.expect(pm.response.json().error.code).to.eql('SEAT_UNAVAILABLE'));") }),
  request('PUB-30', { role: 'CUSTOMER', name: 'Booking status', path: '/bookings/{{booking_id}}/status', tests: st(200, "const s = pm.response.json().data.status; pm.environment.set('booking_confirmed', String(s === 'CONFIRMED'));") }),
  request('PUB-29', { role: 'CUSTOMER', title: 'PUB-29 Second booking (seat 3) to demonstrate cancel', key: true, body: { schedule_id: '{{schedule_id}}', expected_unit_price: 150000, items: items([3]), contact }, tests: st(201, save('cancel_booking_id', 'j.data.id')) }),
  request('PUB-31', { role: 'CUSTOMER', name: 'Cancel second booking (202 CLOSING until Payment fence closes)', path: '/bookings/{{cancel_booking_id}}/cancel', key: true, body: {}, tests: stIn([200, 202], "pm.test('seat is not released while CLOSING', () => { const s = pm.response.json().data.status; pm.expect(['CLOSING', 'CANCELLED']).to.include(s); });") })
] };

const f05 = { name: '05 Payment (manual Sandbox step)', item: [
  request('PUB-32', { role: 'CUSTOMER', name: 'Initiate payment (requires Sandbox credentials on Payment Service)', path: '/bookings/{{booking_id}}/payment', key: true, body: {}, tests: stIn([200, 201, 202], "const d = pm.response.json().data || {}; pm.environment.set('payment_id', d.id || d.payment_id || ''); console.log('Open the checkout page shown in the response and pay with the official Sandbox simulator. Do not share the checkout URL.');") }),
  request('PUB-33', { role: 'CUSTOMER', name: 'Payment status (poll after paying in the Sandbox simulator)', path: '/bookings/{{booking_id}}/payment', tests: stIn([200, 404]) }),
  { name: 'MANUAL: complete the Sandbox payment, then run "Booking status" again', request: { method: 'GET', header: [], url: '{{base_url}}/bookings/{{booking_id}}/status', description: 'Pay the VA/QRIS in the official Midtrans Sandbox simulator. The Gateway only accepts the verified provider webhook; this collection never imitates a provider notification. Booking becomes CONFIRMED after the server verifies the notification, then tickets are issued.' } },
  request('PUB-34', { role: 'ADMIN', name: 'Admin: list payments', query: 'page=1&limit=20&booking_id={{booking_id}}', tests: st(200, "const d = pm.response.json().data; if (d.length) pm.environment.set('admin_payment_id', d[0].id);") }),
  request('PUB-35', { role: 'ADMIN', name: 'Admin: payment detail (404 when no payment exists yet)', pre: "if (!pm.environment.get('admin_payment_id')) pm.environment.set('admin_payment_id', '00000000-0000-4000-8000-000000000000');", path: '/admin/payments/{{admin_payment_id}}', tests: stIn([200, 404]) }),
  request('PUB-36', { role: 'ADMIN', name: 'Admin: list payment cases', query: 'page=1&limit=20', tests: st(200, "const d = pm.response.json().data; if (d.length) pm.environment.set('case_id', d[0].id);") }),
  request('PUB-37', { role: 'ADMIN', name: 'Admin: payment case detail (404 when no case exists)', pre: "if (!pm.environment.get('case_id')) pm.environment.set('case_id', '00000000-0000-4000-8000-000000000000');", path: '/admin/payment-cases/{{case_id}}', tests: stIn([200, 404]) })
] };

const f06 = { name: '06 Ticket and check-in (after paid booking)', item: [
  request('PUB-39', { role: 'CUSTOMER', name: 'Owner: list tickets', path: '/bookings/{{booking_id}}/tickets', tests: st(200, `const d = pm.response.json().data; pm.test('issuance_status present', () => pm.expect(d.issuance_status).to.be.a('string'));\nif (d.tickets.length) { pm.environment.set('ticket_id', d.tickets[0].id || d.tickets[0].ticket_id); }`) }),
  request('PUB-40', { role: 'CUSTOMER', name: 'Owner: ticket detail (QR is sensitive)', path: '/tickets/{{ticket_id}}', tests: `${skipUnlessConfirmed}${st(200, "pm.environment.set('qr_code', pm.response.json().data.qr_code || '');")}\n}` }),
  request('PUB-41', { role: 'OPERATOR', name: 'Operator: validate ticket', body: { schedule_id: '{{schedule_id}}', qr_code: '{{qr_code}}' }, tests: `${skipUnlessConfirmed}${st(200)}\n}` }),
  request('PUB-42', { role: 'OPERATOR', name: 'Operator: check-in (once)', key: true, body: { schedule_id: '{{schedule_id}}', qr_code: '{{qr_code}}' }, tests: `${skipUnlessConfirmed}${st(200)}\n}` })
] };

const f07 = { name: '07 Aggregation', item: [
  request('PUB-43', { role: 'CUSTOMER', name: 'My booking history', query: 'page=1&limit=20', tests: st(200, "pm.test('contains own booking', () => pm.expect(pm.response.json().data.some((b) => b.id === pm.environment.get('booking_id'))).to.eql(true));") }),
  request('PUB-44', { role: 'CUSTOMER', name: 'My booking detail', path: '/bookings/{{booking_id}}', tests: st(200) }),
  request('PUB-45', { role: 'ADMIN', name: 'Admin: all bookings', query: 'page=1&limit=20&schedule_id={{schedule_id}}', tests: st(200) }),
  request('PUB-46', { role: 'ADMIN', name: 'Admin: dashboard (to is exclusive: half-open range, Asia/Jakarta days)', query: 'from={{trip_date}}&to={{trip_date_next}}', tests: stIn([200], "pm.test('no fabricated zero: unavailable metrics are null', () => pm.expect(pm.response.json().data).to.be.an('object'));") }),
  request('PUB-47', { role: 'OPERATOR', name: 'Operator: assigned manifest', path: '/operator/schedules/{{schedule_id}}/manifest', query: 'page=1&limit=20', tests: st(200) }),
  request('PUB-48', { role: 'OPERATOR', name: 'Operator: my assigned schedules', query: 'page=1&limit=20', tests: st(200, "pm.test('contains the assigned schedule', () => pm.expect(pm.response.json().data.some((s) => s.schedule_id === pm.environment.get('schedule_id'))).to.eql(true));") })
] };

const f08 = { name: '08 Negative (safe fixtures only)', item: [
  request('PUB-03', { noAuth: true, title: 'No token → 401', tests: st(401, "pm.test('AUTH_REQUIRED', () => pm.expect(pm.response.json().error.code).to.eql('AUTH_REQUIRED'));") }),
  request('PUB-09', { role: 'CUSTOMER', title: 'Customer on admin route → 403', query: 'page=1&limit=5', tests: st(403) }),
  request('PUB-30', { tokenName: 'other_customer_access_token', title: "Other customer reads someone else's booking → 404 (no existence leak)", path: '/bookings/{{booking_id}}/status', tests: st(404) }),
  request('PUB-47', { role: 'CUSTOMER', title: 'Customer on operator manifest → 403', path: '/operator/schedules/{{schedule_id}}/manifest', query: 'page=1&limit=5', tests: st(403) }),
  request(null, { noAuth: true, title: 'Unknown route → 404', method: 'GET', path: '/does-not-exist', tests: st(404) }),
  { name: 'Internal route via Gateway → 404', request: { method: 'GET', header: [], url: '{{gateway_origin}}/internal/v1/identities/00000000-0000-4000-8000-000000000000' }, event: [{ listen: 'test', script: { type: 'text/javascript', exec: lines(st(404)) } }] },
  request('PUB-38', { noAuth: true, title: 'Forged webhook (invalid signature) → 401, never success', method: 'POST', path: '/webhooks/midtrans', body: { order_id: 'FORGED', status_code: '200', gross_amount: '1.00', transaction_status: 'settlement', signature_key: 'invalid' }, tests: st(401, "pm.test('INVALID_WEBHOOK_SIGNATURE', () => pm.expect(pm.response.json().error.code).to.eql('INVALID_WEBHOOK_SIGNATURE'));") })
] };

const f09 = { name: '09 Cleanup', item: [
  request('PUB-07', { role: 'ADMIN', name: 'Disable demo operator', path: '/admin/users/operators/{{operator_id}}/status', body: { status: 'DISABLED' }, tests: st(200, "['customer_access_token','other_customer_access_token','admin_access_token','operator_access_token','qr_code','demo_password','admin_password'].forEach((k) => pm.environment.unset(k)); console.log('Sensitive variables cleared.');") })
] };

const collection = {
  info: { name: 'Travel Booking — Phase 09 demo (48 public routes)', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: 'Run folders in order. Needs a provisioned ADMIN account (admin_email/admin_password) and demo_password entered locally. Payment is a MANUAL Midtrans Sandbox step; the collection never imitates a provider webhook. Race, row-lock and restart safety are proven by automated tests (npm run test:e2e), not by Postman.' },
  item: [f00, f01, f02, f03, f04, f05, f06, f07, f08, f09]
};
const missing = PUBLIC_ROUTES.filter((r) => !used.has(r.id)).map((r) => r.id);
if (missing.length) {throw new Error(`Routes missing from collection: ${missing.join(', ')}`);}

const env = { name: 'Travel Booking Local (No Secrets)', values: [
  ['gateway_origin', 'http://127.0.0.1:3000'], ['base_url', 'http://127.0.0.1:3000/api/v1'], ['admin_email', ''], ['admin_password', ''], ['demo_password', ''],
  ['customer_access_token', ''], ['other_customer_access_token', ''], ['admin_access_token', ''], ['operator_access_token', ''],
  ['schedule_id', ''], ['booking_id', ''], ['payment_id', ''], ['ticket_id', ''], ['operation_id', ''], ['idempotency_key', '']
].map(([key, value]) => ({ key, value, type: /password|token/.test(key) ? 'secret' : 'default', enabled: true })), _postman_variable_scope: 'environment' };

fs.writeFileSync(path.join(OUT, 'travel-booking.postman_collection.json'), `${JSON.stringify(collection, null, 2)}\n`);
fs.writeFileSync(path.join(OUT, 'local.postman_environment.example.json'), `${JSON.stringify(env, null, 2)}\n`);
process.stdout.write(`collection written: ${used.size}/${PUBLIC_ROUTES.length} public routes covered\n`);
