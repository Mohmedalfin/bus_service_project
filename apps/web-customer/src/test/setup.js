import '@travel-booking/ui/testing/setup';

// jsdom tidak punya ResizeObserver (dipakai Lenis di browser nyata); stub hanya untuk uji.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
