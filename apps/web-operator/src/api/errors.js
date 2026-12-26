import { createErrorMessages } from '@travel-booking/ui';

// Pesan galat khusus aplikasi petugas; kode umum ada di @travel-booking/ui.
export const { describeError, fieldErrors } = createErrorMessages({
  codes: {
    ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi admin.',
    NOT_OPERATOR_ACCOUNT: 'Halaman ini hanya untuk akun petugas.'
  }
});
