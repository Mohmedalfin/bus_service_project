// Tanda "sudah dibaca" per akun di perangkat ini (server tidak menyimpannya). Hanya id pesanan + status, tanpa data pribadi.
const PREFIX = 'tb.notif-read.v1:';
const MAX = 200;

export function loadRead(userId) {
  try {
    const parsed = JSON.parse(globalThis.localStorage.getItem(PREFIX + userId));
    return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveRead(userId, ids) {
  try {
    globalThis.localStorage.setItem(PREFIX + userId, JSON.stringify([...ids].slice(-MAX)));
  } catch {
    // penyimpanan penuh/diblokir: tanda dibaca hanya berlaku selama halaman terbuka
  }
}
