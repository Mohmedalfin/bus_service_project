import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { Icon } from '../components/Icon.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { useBookingStatus } from '../hooks/useBookingStatus.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { formatRupiah } from '../lib/format.js';

const pad = (n) => String(n ?? 0).padStart(2, '0');
// Kode tampilan singkat; id booking (UUID) tetap rujukan sebenarnya.
const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;

const TERMINAL = {
  EXPIRED: { title: 'Waktu pembayaran habis', body: 'Pesanan kedaluwarsa dan kursi dilepas. Anda dapat memesan ulang bila kursi masih tersedia.' },
  CANCELLED: { title: 'Pesanan dibatalkan', body: 'Kursi telah dilepas. Tidak ada pembayaran yang diproses.' },
  FAILED: { title: 'Pesanan tidak dapat dibuat', body: 'Kursi tidak berhasil ditahan, jadi tidak ada tagihan. Silakan pilih kursi lagi.' }
};

function Countdown({ booking, offsetMs, onExpire }) {
  const { minutes, seconds } = useCountdown(booking.expires_at, offsetMs, onExpire);
  return (
    <div className="countdown" role="timer" aria-label={`Sisa waktu ${minutes} menit ${seconds} detik`}>
      <div><b>{pad(minutes)}</b><small>menit</small></div><span className="colon">:</span><div><b>{pad(seconds)}</b><small>detik</small></div>
    </div>
  );
}

// Layar 06 · Hold kursi & menunggu pembayaran (PUB-30, PUB-31). Tombol bayar (PUB-32) ditambahkan pada fase F04.
export function PayPage() {
  const { bookingId } = useParams();
  const { status, booking, offsetMs, error, reload, cancel } = useBookingStatus(bookingId);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);

  async function doCancel() {
    setCancelling(true);
    setCancelError(null);
    try {
      await cancel();
      setConfirming(false);
    } catch (e) {
      setCancelError(describeError(e));
      if (e.code === 'INVALID_STATE') {
        reload(); // status berubah di server (mis. sudah dibayar): tampilkan keadaan sebenarnya
      }
    } finally {
      setCancelling(false);
    }
  }

  if (status === 'error') {
    const missing = ['NOT_FOUND', 'INVALID_ID'].includes(error.code);
    return (
      <div className="page">
        <Topbar title="Pembayaran" backTo="/cari" />
        <div className="card state-card" role="alert">
          <h2 className="value">Pesanan belum dapat ditampilkan</h2>
          <p className="muted">{missing ? 'Pesanan tidak ditemukan.' : describeError(error)}</p>
          {missing ? <Link className="btn sm ghost" to="/cari">Cari jadwal</Link> : <button type="button" className="btn sm" onClick={reload}>Coba lagi</button>}
        </div>
      </div>
    );
  }
  if (!booking) {
    return <div className="page"><Topbar title="Pembayaran" backTo="/cari" /><div className="card skeleton" aria-busy="true" aria-label="Memuat pesanan" /></div>;
  }

  const code = bookingCode(booking.id);
  const state = booking.status;

  if (TERMINAL[state]) {
    return (
      <div className="page">
        <Topbar title="Pesanan" backTo="/cari" />
        <div className="card state-card" role="status">
          <span className="chip off">{state === 'EXPIRED' ? 'Kedaluwarsa' : state === 'CANCELLED' ? 'Dibatalkan' : 'Gagal'}</span>
          <h2 className="value" style={{ fontSize: 18 }}>{TERMINAL[state].title}</h2>
          <p className="muted">{TERMINAL[state].body}</p>
          <p className="label">{code}</p>
          <Link className="btn sm" to={`/trip/${booking.schedule_id}/kursi`}>Pilih kursi lagi</Link>
          <Link className="link" to="/cari">Cari jadwal lain</Link>
        </div>
      </div>
    );
  }

  const waiting = state === 'CREATING' || state === 'CLOSING';
  const holding = state === 'PENDING_PAYMENT';
  const beyond = !waiting && !holding; // CONFIRMING / CONFIRMED / PAYMENT_EXCEPTION: ditangani penuh pada fase pembayaran
  const chip = { CREATING: 'Menahan kursi…', CLOSING: 'Membatalkan…', PENDING_PAYMENT: 'Menunggu pembayaran', CONFIRMING: 'Memverifikasi pembayaran', CONFIRMED: 'Terkonfirmasi', PAYMENT_EXCEPTION: 'Perlu bantuan petugas' }[state] || state;

  return (
    <div className="page pay-page">
      <Topbar title="Pembayaran" backTo="/cari" />
      <Stepper current={3} />
      <div className="card blue hold-card">
        <div className="blob" style={{ width: 180, height: 180, right: -50, top: -60, opacity: 0.2 }} />
        <span className={`chip ${beyond ? 'ok' : 'wait'}`}>{chip}</span>
        {holding && (
          <>
            <div className="label" style={{ marginTop: 14 }}>Selesaikan dalam</div>
            <Countdown booking={booking} offsetMs={offsetMs} onExpire={reload} />
          </>
        )}
        {waiting && <p className="label" style={{ marginTop: 14 }} aria-live="polite">{state === 'CREATING' ? 'Sedang menahan kursi Anda. Jangan tutup halaman ini.' : 'Sedang membatalkan dan melepas kursi.'}</p>}
        {booking.total_amount !== null && (
          <>
            <div className="label" style={{ marginTop: 16 }}>Total pembayaran</div>
            <div className="hold-total">{formatRupiah(booking.total_amount)}</div>
          </>
        )}
      </div>
      <div className="card">
        <div className="kv"><span className="label">Kode booking</span><span className="value">{code}</span></div>
        <div className="dash" style={{ margin: '8px 0' }} />
        <div className="kv"><span className="label">Jumlah kursi</span><span className="value" style={{ fontSize: 14 }}>{booking.seat_count} kursi{booking.unit_price !== null ? ` × ${formatRupiah(booking.unit_price)}` : ''}</span></div>
      </div>
      {state === 'PENDING_PAYMENT' && <p className="notice wait"><Icon name="clock" className="sm" />Kursi dilepas hanya setelah sistem memastikan tidak ada pembayaran yang masuk.</p>}
      {state === 'CONFIRMING' && <p className="notice wait" role="status"><Icon name="clock" className="sm" />Pembayaran Anda sedang diverifikasi. Jangan membayar ulang.</p>}
      {state === 'CONFIRMED' && <p className="notice info" role="status"><Icon name="check" className="sm" />Pesanan terkonfirmasi. <Link to={`/pesanan/${booking.id}`}>Lihat pesanan</Link></p>}
      {state === 'PAYMENT_EXCEPTION' && <p className="notice wait" role="status"><Icon name="info" className="sm" />Ada kendala pada pembayaran ini. Hubungi petugas dengan menyebut kode {code}.</p>}
      {error && <p className="form-error" role="alert">{describeError(error)}</p>}

      {(holding || state === 'CREATING') && (
        <div className="bottombar">
          {holding && (
            <>
              <button type="button" className="btn" disabled aria-disabled="true"><Icon name="wallet" />Bayar Sekarang</button>
              <p className="ssl">Pembayaran Sandbox Midtrans diaktifkan pada fase berikutnya.</p>
            </>
          )}
          {cancelError && <p className="form-error" role="alert">{cancelError}</p>}
          {!confirming ? (
            <button type="button" className="btn ghost" style={{ marginTop: 10, height: 46 }} onClick={() => { setConfirming(true); setCancelError(null); }} disabled={cancelling}>Batalkan Pesanan</button>
          ) : (
            <div className="confirm-box" role="alertdialog" aria-label="Konfirmasi pembatalan">
              <p className="muted">Batalkan pesanan ini? Kursi akan dilepas dan tidak dapat dikembalikan.</p>
              <div className="row" style={{ gap: 10 }}>
                <button type="button" className="btn ghost" style={{ height: 46 }} onClick={() => setConfirming(false)} disabled={cancelling}>Kembali</button>
                <button type="button" className="btn" style={{ height: 46 }} onClick={doCancel} disabled={cancelling}>{cancelling ? 'Membatalkan…' : 'Ya, batalkan'}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
