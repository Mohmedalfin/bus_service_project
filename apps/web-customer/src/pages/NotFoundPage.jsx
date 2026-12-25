import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="page">
      <h1 className="page-title">Halaman tidak ditemukan</h1>
      <section className="page-card">
        <p className="muted">Alamat yang Anda buka tidak tersedia.</p>
        <ul className="nav-list"><li><Link to="/">Kembali ke awal</Link></li></ul>
      </section>
    </div>
  );
}
