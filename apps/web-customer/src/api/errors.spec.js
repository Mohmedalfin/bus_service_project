import { describe, expect, it } from 'vitest';
import { describeError, fieldErrors } from './errors.js';

describe('describeError', () => {
  it('memakai pesan Indonesia untuk kode dikenal dan tidak membocorkan pesan server', () => {
    expect(describeError({ code: 'INVALID_CREDENTIALS', message: 'SQL error' })).toBe('Email atau kata sandi tidak sesuai.');
    expect(describeError({ code: 'EMAIL_UNAVAILABLE' })).toContain('sudah terdaftar');
  });
  it('RATE_LIMITED menyebut detik bila Retry-After diketahui', () => {
    expect(describeError({ code: 'RATE_LIMITED', retryAfter: 60 })).toContain('60 detik');
    expect(describeError({ code: 'RATE_LIMITED' })).toContain('sebentar lagi');
  });
  it('kode tak dikenal: 5xx generik, selain itu pesan netral', () => {
    expect(describeError({ code: 'WHAT', status: 500 })).toContain('server');
    expect(describeError({ code: 'WHAT', status: 400 })).toContain('tidak dapat diproses');
    expect(describeError(null)).toContain('server');
  });
});

describe('fieldErrors', () => {
  it('memetakan details ke pesan per field dan mengambil yang pertama', () => {
    expect(fieldErrors({ details: [{ field: 'password', reason: 'INVALID_PASSWORD_LENGTH' }, { field: 'password', reason: 'X' }, { field: 'email', reason: 'INVALID_EMAIL' }, { field: 'zzz', reason: 'UNKNOWN' }] }))
      .toEqual({ password: 'Kata sandi harus 12–128 karakter.', email: 'Format email tidak valid.', zzz: 'Isian tidak valid.' });
    expect(fieldErrors({})).toEqual({});
  });
});
