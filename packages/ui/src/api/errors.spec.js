import { describe, expect, it } from 'vitest';
import { createErrorMessages } from './errors.js';

describe('createErrorMessages', () => {
  const { describeError, fieldErrors } = createErrorMessages({ codes: { KHUSUS: 'Pesan khusus.', FORBIDDEN: 'Ditimpa.' }, fields: { INVALID_X: 'X salah.' } });

  it('menggabungkan pesan umum dengan pesan aplikasi; aplikasi menang', () => {
    expect(describeError({ code: 'KHUSUS' })).toBe('Pesan khusus.');
    expect(describeError({ code: 'FORBIDDEN' })).toBe('Ditimpa.');
    expect(describeError({ code: 'NOT_FOUND' })).toBe('Data tidak ditemukan.');
    expect(fieldErrors({ details: [{ field: 'x', reason: 'INVALID_X' }, { field: 'email', reason: 'INVALID_EMAIL' }] })).toEqual({ x: 'X salah.', email: 'Format email tidak valid.' });
  });

  it('kode milik satu aplikasi tidak bocor ke aplikasi lain dan pesan server tidak ditampilkan', () => {
    const other = createErrorMessages();
    expect(other.describeError({ code: 'KHUSUS', status: 400, message: 'SQL error' })).toBe('Permintaan tidak dapat diproses. Coba lagi.');
  });
});
