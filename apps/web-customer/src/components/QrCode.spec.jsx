import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QrCode } from './QrCode.jsx';

const VALUE = 'Xk3_9aQ-Lm0pZr7uVbN2cYd5eFgH8iJkL1mOqRsTuVw';

describe('QrCode', () => {
  it('menggambar SVG dengan label generik; nilai QR tidak muncul sebagai teks atau atribut', () => {
    const { container } = render(<QrCode value={VALUE} />);
    const svg = screen.getByRole('img', { name: 'Kode QR tiket' });
    expect(svg.querySelector('path').getAttribute('d').length).toBeGreaterThan(200);
    expect(container.innerHTML).not.toContain(VALUE);
    expect(container.textContent).toBe('');
  });
  it('deterministik per nilai dan berbeda untuk nilai lain', () => {
    const d = (v) => render(<QrCode value={v} />).container.querySelector('path').getAttribute('d');
    expect(d(VALUE)).toBe(d(VALUE));
    expect(d(VALUE)).not.toBe(d(`${VALUE.slice(0, -1)}A`));
  });
  it('punya zona tenang 4 modul di setiap sisi', () => {
    const { container } = render(<QrCode value={VALUE} />);
    const size = Number(container.querySelector('svg').getAttribute('viewBox').split(' ')[2]);
    const coords = [...container.querySelector('path').getAttribute('d').matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(Math.min(...coords.flat())).toBeGreaterThanOrEqual(4);
    expect(Math.max(...coords.flat())).toBeLessThanOrEqual(size - 5);
  });
});
