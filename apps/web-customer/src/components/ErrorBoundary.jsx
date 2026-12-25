import { Component } from 'react';

// Jaring pengaman terakhir: galat render tak terduga tidak boleh menjadi layar putih. Tidak menampilkan detail
// galat (stack/pesan internal) kepada pengguna dan tidak mencatat data apa pun ke konsol.
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <main className="app-shell">
        <div className="page" role="alert">
          <h1 className="page-title">Terjadi kesalahan</h1>
          <section className="page-card">
            <p className="muted">Halaman tidak dapat ditampilkan. Pesanan dan pembayaran Anda tidak terpengaruh.</p>
            <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => window.location.assign('/')}>Muat ulang aplikasi</button>
          </section>
        </div>
      </main>
    );
  }
}
