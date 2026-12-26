import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary.jsx';

function Boom() {
  throw new Error('rahasia internal: SELECT * FROM users');
}

describe('ErrorBoundary', () => {
  it('menampilkan halaman galat aman tanpa detail internal', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Terjadi kesalahan');
    expect(screen.queryByText(/SELECT|rahasia/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Muat ulang aplikasi' })).toBeInTheDocument();
    spy.mockRestore();
  });
  it('merender anak bila tidak ada galat', () => {
    render(<ErrorBoundary><p>aman</p></ErrorBoundary>);
    expect(screen.getByText('aman')).toBeInTheDocument();
  });
});
