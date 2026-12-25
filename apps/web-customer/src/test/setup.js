import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(cleanup);

// jsdom tidak punya ResizeObserver (dipakai Lenis di browser nyata); stub hanya untuk uji.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom belum mengimplementasikan scrollTo; aplikasi memanggilnya saat berpindah halaman.
window.scrollTo = () => {};
