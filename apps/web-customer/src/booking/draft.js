// Draf pesanan lintas layar (kursi terpilih -> data penumpang -> bayar). Disimpan di sessionStorage
// agar bertahan saat pengguna diarahkan login lalu kembali. Berisi hanya data publik jadwal;
// harga final tetap dihitung server saat booking dibuat.
const KEY = 'tb.draft.v1';

function store() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

export function saveDraft(draft) {
  const s = store();
  if (s) {
    s.setItem(KEY, JSON.stringify(draft));
  }
}

function valid(d) {
  return d && typeof d.scheduleId === 'string' && Array.isArray(d.seats) && d.seats.length > 0
    && d.seats.every((s) => s && typeof s.scheduleSeatId === 'string' && typeof s.seatLabel === 'string')
    && Number.isInteger(d.unitPrice) && d.trip && typeof d.trip === 'object';
}

export function loadDraft() {
  const s = store();
  if (!s) {
    return null;
  }
  try {
    const parsed = JSON.parse(s.getItem(KEY));
    if (valid(parsed)) {
      return parsed;
    }
  } catch {
    // diabaikan: dianggap tidak ada draf
  }
  s.removeItem(KEY);
  return null;
}

export function clearDraft() {
  const s = store();
  if (s) {
    s.removeItem(KEY);
  }
}
