// jsdom tidak menyediakan matchMedia; helper ini menirunya dengan reduced-motion dan lebar layar terkontrol.
export function mockMatchMedia(reduced, { wide = false } = {}) {
  const lists = new Map();
  const valueOf = (query) => (query.includes('reduced-motion') ? reduced : wide);
  window.matchMedia = (query) => {
    if (!lists.has(query)) {
      const listeners = new Set();
      lists.set(query, { media: query, matches: valueOf(query), listeners, addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) });
    }
    return lists.get(query);
  };
  return {
    // Mengubah preferensi reduced-motion saat berjalan.
    set(value) {
      for (const [query, mql] of lists) {
        if (query.includes('reduced-motion')) {
          mql.matches = value;
          mql.listeners.forEach((fn) => fn({ matches: value }));
        }
      }
    }
  };
}
