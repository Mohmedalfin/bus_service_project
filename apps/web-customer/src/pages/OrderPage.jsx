import { Link, Navigate, useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { Icon } from '../components/Icon.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { useBookingStatus } from '../hooks/useBookingStatus.js';
import { usePaymentFact } from '../hooks/usePaymentFact.js';
import { formatDateTime, formatRupiah } from '../lib/format.js';

const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;

// Pantau sampai keadaan menetap. Berhenti otomatis setelah 5 menit; selanjutnya pengguna memuat ulang manual.
export const ORDER_POLL = { pollMs: 3000, maxPollMs: 5 * 60 * 1000 };
const shouldPoll = (b) => ['CREATING', 'CLOSING', 'CONFIRMING', 'PENDING_PAYMENT'].includes(b.status) || (b.status === 'CONFIRMED' && b.issuance_status !== 'ISSUED');

const ISSUANCE = {
  NOT_REQUESTED: { tone: 'wait', label: 'Sedang diterbitkan', text: 'Biasanya selesai dalam beberapa detik. Anda tidak perlu membayar ulang.' },
  PENDING: { tone: 'wait', label: 'Sedang diterbitkan', text: 'Biasanya selesai dalam beberapa detik. Anda tidak perlu membayar ulang.' },
  ISSUED: { tone: 'ok', label: 'Diterbitkan', text: 'E-ticket sudah diterbitkan untuk pesanan ini.' },
  RETRY_REQUIRED: { tone: 'wait', label: 'Penerbitan tertunda', text: 'Penerbitan sedang dicoba ulang oleh sistem. Pesanan Anda tetap sah dan tidak perlu dibayar ulang.' }
};

// Layar 07 · Status setelah bayar (PUB-30, PUB-33). "Berhasil" hanya ditampilkan bila booking CONFIRMED menurut server;
// kembali dari halaman provider tidak pernah dianggap bukti bayar.
export function OrderPage() {
  const { bookingId } = useParams();
  const { status, booking, error, reload, pollingStopped } = useBookingStatus(bookingId, { ...ORDER_POLL, shouldPoll });
  const { payment } = usePaymentFact(bookingId, booking?.status);

  if (status === 'error') {
    const missing = ['NOT_FOUND', 'INVALID_ID'].includes(error.code);
    return (
      <div className="page">
        <Topbar title="Pesanan" backTo="/cari" />
        <div className="card state-card" role="alert">
          <h2 className="value">Pesanan belum dapat ditampilkan</h2>
          <p className="muted">{missing ? 'Pesanan tidak ditemukan.' : describeError(error)}</p>
          {missing ? <Link className="btn sm ghost" to="/cari">Cari jadwal</Link> : <button type="button" className="btn sm" onClick={reload}>Coba lagi</button>}
        </div>
      </div>
    );
  }
  if (!booking) {
    return <div className="page"><Topbar title="Pesanan" backTo="/cari" /><div className="card skeleton" aria-busy="true" aria-label="Memuat pesanan" /></div>;
  }

  const state = booking.status;
  if (['CREATING', 'CLOSING', 'EXPIRED', 'CANCELLED', 'FAILED'].includes(state)) {
    return <Navigate to={`/pesanan/${booking.id}/bayar`} replace />; // layar hold menangani status ini
  }

  const code = bookingCode(booking.id);
  const confirmed = state === 'CONFIRMED';
  const issuance = ISSUANCE[booking.issuance_status] || ISSUANCE.PENDING;
  const hero = {
    CONFIRMED: { chip: 'Terkonfirmasi', tone: 'ok', title: <>Pembayaran <b>Berhasil!</b></>, text: 'Pesanan Anda terkonfirmasi dan kursi sudah menjadi milik Anda.' },
    CONFIRMING: { chip: 'Memverifikasi', tone: 'wait', title: <>Memverifikasi <b>Pembayaran</b></>, text: 'Kami sedang memastikan pembayaran Anda dengan penyedia pembayaran. Jangan membayar ulang.' },
    PENDING_PAYMENT: { chip: 'Menunggu pembayaran', tone: 'wait', title: <>Menunggu <b>Konfirmasi</b></>, text: 'Belum ada pembayaran yang terkonfirmasi. Bila Anda sudah membayar, status akan diperbarui otomatis.' },
    PAYMENT_EXCEPTION: { chip: 'Perlu bantuan petugas', tone: 'wait', title: <>Pembayaran <b>Perlu Ditinjau</b></>, text: 'Pembayaran Anda memerlukan penanganan petugas. Jangan membayar ulang dan sebutkan kode booking saat menghubungi petugas.' }
  }[state];

  return (
    <div className="page order-page">
      <Topbar title="Pesanan" backTo="/cari" />
      <div className="order-hero" role="status" aria-live="polite">
        {confirmed && <div className="confetti" aria-hidden="true">{[...Array(6)].map((_, i) => <i key={i} />)}</div>}
        <div className={`order-badge ${hero.tone}`}><Icon name={confirmed ? 'check' : 'clock'} /></div>
        <h2 className="h-title">{hero.title}</h2>
        <p className="muted">{hero.text}</p>
      </div>

      <div className="card">
        <div className="kv"><span className="label">Pesanan</span><span className={`chip ${hero.tone}`}>{hero.chip}</span></div>
        {confirmed && (
          <div className="kv"><span className="label">E-ticket</span><span className={`chip ${issuance.tone}`}>{issuance.label}</span></div>
        )}
        {confirmed && (
          <>
            <div className="dash" style={{ margin: '10px 0' }} />
            <div className={`step${booking.issuance_status === 'ISSUED' ? '' : ' now'}`}>
              <div className="dot"><Icon name={booking.issuance_status === 'ISSUED' ? 'check' : 'clock'} className="sm" /></div>
              <div><b>{issuance.label}</b><div className="muted" style={{ fontSize: 12.5 }}>{issuance.text}</div></div>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="kv"><span className="label">Kode booking</span><span className="value">{code}</span></div>
        {booking.total_amount !== null && <div className="kv"><span className="label">{confirmed ? 'Total dibayar' : 'Total pesanan'}</span><span className="value">{formatRupiah(booking.total_amount)}</span></div>}
        {confirmed && payment?.paid_at && <div className="kv"><span className="label">Dibayar</span><span className="value" style={{ fontSize: 13.5 }}>{formatDateTime(payment.paid_at)}</span></div>}
        <div className="kv"><span className="label">Jumlah kursi</span><span className="value" style={{ fontSize: 14 }}>{booking.seat_count} kursi</span></div>
      </div>

      {state === 'PENDING_PAYMENT' && <p className="notice wait"><Icon name="clock" className="sm" /><span>Anda dapat <Link to={`/pesanan/${booking.id}/bayar`}>kembali ke halaman pembayaran</Link> selama waktu tahan kursi belum habis.</span></p>}
      {pollingStopped && (
        <div className="notice info" role="status">
          <Icon name="info" className="sm" />
          <span>Pembaruan otomatis dihentikan. <button type="button" className="link-btn" onClick={reload}>Perbarui status</button></span>
        </div>
      )}
      {error && <p className="form-error" role="alert">{describeError(error)}</p>}

      <div className="bottombar">
        {confirmed && (
          <>
            <button type="button" className="btn" disabled aria-disabled="true"><Icon name="check" />Lihat E-ticket</button>
            <p className="ssl">Tampilan e-ticket diaktifkan pada fase berikutnya.</p>
          </>
        )}
        <Link className="btn ghost" style={{ marginTop: confirmed ? 10 : 0, height: 46 }} to="/cari">Ke Beranda</Link>
      </div>
    </div>
  );
}
