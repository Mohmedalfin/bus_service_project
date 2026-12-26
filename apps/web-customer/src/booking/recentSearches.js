// "Pencarian terakhir" (mockup layar 02). Hanya kota/penumpang, tanpa data pribadi; maksimal 5 entri.
const KEY = 'tb.recent-searches.v1';
const MAX = 5;

function store() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function loadRecent() {
  const s = store();
  if (!s) {
    return [];
  }
  try {
    const parsed = JSON.parse(s.getItem(KEY));
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r.origin === 'string' && typeof r.destination === 'string' && Number.isInteger(r.pax)).slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

export function addRecent({ origin, destination, pax }) {
  const s = store();
  if (!s) {
    return;
  }
  const list = loadRecent().filter((r) => !(r.origin === origin && r.destination === destination));
  s.setItem(KEY, JSON.stringify([{ origin, destination, pax }, ...list].slice(0, MAX)));
}

export function clearRecent() {
  const s = store();
  if (s) {
    s.removeItem(KEY);
  }
}
