import { createErrorMessages } from '@travel-booking/ui';

// Pesan galat khusus konsol admin; kode umum ada di @travel-booking/ui.
export const { describeError, fieldErrors } = createErrorMessages({
  codes: {
    ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi pengelola sistem.',
    NOT_ADMIN_ACCOUNT: 'Halaman ini hanya untuk akun admin.'
  }
});
