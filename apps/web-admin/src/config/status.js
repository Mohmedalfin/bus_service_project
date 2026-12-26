import { BOOKING_STATUS_LABEL } from '@travel-booking/ui';

export const SCHEDULE_STATUS = Object.freeze({
  DRAFT: { label: 'Draf', tone: 'wait' },
  PUBLISHED: { label: 'Dijual', tone: 'ok' },
  DEPARTED: { label: 'Berangkat', tone: 'info' },
  COMPLETED: { label: 'Selesai', tone: 'off' },
  CANCELLED: { label: 'Dibatalkan', tone: 'off' }
});

// Sama dengan yang dilihat pelanggan, kecuali kasus yang justru harus ditangani admin.
export const BOOKING_STATUS = Object.freeze({ ...BOOKING_STATUS_LABEL, PAYMENT_EXCEPTION: { label: 'Bermasalah', tone: 'bad' } });
