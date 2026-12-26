// Pemeriksaan bantu di klien, sama dengan aturan service. Server tetap penentu.
const CODE_RE = /^[A-Z0-9_-]{2,32}$/;

export const codeError = (value) => (CODE_RE.test(value.trim().toUpperCase()) ? null : 'Pakai 2–32 huruf, angka, atau tanda hubung.');

export const textError = (label, max) => (value) => {
  const { length } = value.trim();
  if (length === 0) {
    return `${label} wajib diisi.`;
  }
  return length <= max ? null : `${label} maksimal ${max} karakter.`;
};

export function newPasswordError(value) {
  const { length } = Array.from(value);
  return length >= 12 && length <= 128 ? null : 'Kata sandi harus 12–128 karakter.';
}
