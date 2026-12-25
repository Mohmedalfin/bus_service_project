// jsdom tidak menyediakan matchMedia; helper ini menirunya dengan state reduced-motion terkontrol.
export function mockMatchMedia(reduced) {
  const listeners = new Set();
  const mql = {
    matches: reduced,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (_t, fn) => listeners.add(fn),
    removeEventListener: (_t, fn) => listeners.delete(fn)
  };
  window.matchMedia = () => mql;
  return {
    set(value) {
      mql.matches = value;
      listeners.forEach((fn) => fn({ matches: value }));
    }
  };
}
