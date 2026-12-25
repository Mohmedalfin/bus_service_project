// Validasi bantu di klien; aturan sebenarnya tetap di server.
const PHONE_RE = /^[+0-9][0-9\s()-]{5,31}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailError(value) {
  const v = value.trim();
  if (!v) {
    return 'Email wajib diisi.';
  }
  return v.length <= 254 && EMAIL_RE.test(v) ? null : 'Format email tidak valid.';
}

export function phoneError(value) {
  if (!value.trim()) {
    return 'Nomor telepon wajib diisi.';
  }
  return PHONE_RE.test(value.trim()) ? null : 'Nomor telepon tidak valid.';
}

export function nameError(value, subject = 'Nama') {
  const { length } = value.trim();
  if (length === 0) {
    return `${subject} wajib diisi.`;
  }
  return length <= 120 ? null : `${subject} maksimal 120 karakter.`;
}

// Membuang pesan kosong sehingga "tidak ada kunci" berarti "tidak ada galat".
export function onlyErrors(map) {
  return Object.fromEntries(Object.entries(map).filter(([, message]) => message));
}
