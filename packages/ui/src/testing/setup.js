import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(cleanup);

// jsdom belum mengimplementasikan scrollTo; aplikasi memanggilnya saat berpindah halaman.
window.scrollTo = () => {};
