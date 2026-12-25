// Penanda "sedang membayar" agar halaman kembali dari Snap tahu booking mana yang dipantau.
// Parameter yang ditambahkan provider pada URL kembali TIDAK dipercaya sebagai bukti bayar (FE-05).
const KEY = 'tb.pay.v1';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function store() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

export function markPaying(bookingId) {
  store()?.setItem(KEY, JSON.stringify({ bookingId }));
}

// Baca tanpa efek samping: aman dipanggil saat render (StrictMode memanggil dua kali).
export function peekPayingMarker() {
  try {
    const parsed = JSON.parse(store()?.getItem(KEY));
    return parsed && typeof parsed.bookingId === 'string' && UUID_V4.test(parsed.bookingId) ? parsed.bookingId : null;
  } catch {
    return null;
  }
}

export function clearPayingMarker() {
  store()?.removeItem(KEY);
}
