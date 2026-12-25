// Tujuan kembali setelah login hanya boleh path internal. Menolak URL absolut, `//host`,
// `/\host`, skema (`javascript:`), dan karakter kontrol agar tidak menjadi open redirect.
export function safeReturnPath(candidate, fallback = '/cari') {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 512) {
    return fallback;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(candidate)) {
    return fallback;
  }
  if (!candidate.startsWith('/') || candidate.startsWith('//')) {
    return fallback;
  }
  if (candidate === '/masuk' || candidate === '/daftar' || candidate.startsWith('/masuk?') || candidate.startsWith('/daftar?')) {
    return fallback;
  }
  return candidate;
}
