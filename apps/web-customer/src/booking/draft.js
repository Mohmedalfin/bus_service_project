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

// Menggabungkan sebagian field ke draf yang ada (mis. niat pemesanan: Idempotency-Key + tanda tangan payload).
export function updateDraft(patch) {
  const current = loadDraft();
  if (current) {
    saveDraft({ ...current, ...patch });
  }
}

export function clearDraft() {
  const s = store();
  if (s) {
    s.removeItem(KEY);
  }
}
