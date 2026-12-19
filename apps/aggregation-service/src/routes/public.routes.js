const express = require('express');
const { createJsonBodyMiddleware } = require('@travel-booking/shared-utils');

function createPublicRouter({ authenticate, handler }) {
  const router = express.Router();
  router.use(createJsonBodyMiddleware({ maxBytes: 0 }));
  router.get('/trips', authenticate(), handler('search', 'search'));
  router.get('/trips/:schedule_id', authenticate(), handler('trip', 'none', 'schedule_id'));
  router.get('/trips/:schedule_id/seats', authenticate(), handler('seats', 'none', 'schedule_id'));
  router.get('/bookings', authenticate(['CUSTOMER']), handler('history', 'history'));
  router.get('/bookings/:booking_id', authenticate(['CUSTOMER', 'ADMIN']), handler('detail', 'none', 'booking_id'));
  router.get('/admin/bookings', authenticate(['ADMIN']), handler('history', 'adminList'));
  router.get('/admin/dashboard', authenticate(['ADMIN']), handler('dashboard', 'dashboard'));
  router.get('/operator/schedules/:schedule_id/manifest', authenticate(['OPERATOR']), handler('manifest', 'manifest', 'schedule_id'));
  return router;
}
module.exports = { createPublicRouter };
