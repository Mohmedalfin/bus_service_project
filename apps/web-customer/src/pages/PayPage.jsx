import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { getPayment, startPayment } from '../api/payments.js';
import { markPaying } from '../booking/paymentMarker.js';
import { isTrustedCheckoutUrl, navigation } from '../lib/checkoutUrl.js';
import { useSession } from '../session/SessionProvider.jsx';
import { Icon } from '../components/Icon.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { useBookingStatus } from '../hooks/useBookingStatus.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { formatRupiah } from '../lib/format.js';

// Penantian checkout saat PUB-32 membalas 202 (INITIATING/UNKNOWN): baca PUB-33 sampai checkout siap.
export const CHECKOUT_WAIT = { pollMs: 2000, maxPolls: 30 };
const sleep = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); });
});

const pad = (n) => String(n ?? 0).padStart(2, '0');
// Kode tampilan singkat; id booking (UUID) tetap rujukan sebenarnya.
const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;

const TERMINAL = {
  EXPIRED: { title: 'Waktu pembayaran habis', body: 'Pesanan kedaluwarsa dan kursi dilepas. Anda dapat memesan ulang bila kursi masih tersedia.' },
  CANCELLED: { title: 'Pesanan dibatalkan', body: 'Kursi telah dilepas. Tidak ada pembayaran yang diproses.' },
  FAILED: { title: 'Pesanan tidak dapat dibuat', body: 'Kursi tidak berhasil ditahan, jadi tidak ada tagihan. Silakan pilih kursi lagi.' }
};

// Backend baru menandai EXPIRED setelah pemindaian deadline berikutnya (bisa puluhan detik setelah expires_at):
// begitu hitung mundur habis dan server masih PENDING_PAYMENT, terus pantau sampai server memutuskan (FE-04, FE-12).
const EXPIRY_GRACE_POLL_MS = 3 * 60 * 1000;
const pollPastDeadline = (booking, offsetMs) => ['CREATING', 'CLOSING'].includes(booking.status)
  || (booking.status === 'PENDING_PAYMENT' && Date.parse(booking.expires_at) <= Date.now() + offsetMs);

function Countdown({ booking, offsetMs, onExpire }) {
  const { minutes, seconds } = useCountdown(booking.expires_at, offsetMs, onExpire);
  return (
    <div className="countdown" role="timer" aria-label={`Sisa waktu ${minutes} menit ${seconds} detik`}>
      <div><b>{pad(minutes)}</b><small>menit</small></div><span className="colon">:</span><div><b>{pad(seconds)}</b><small>detik</small></div>
    </div>
  );
}

// Layar 06 · Hold kursi & menunggu pembayaran (PUB-30, PUB-31, PUB-32). Hasil bayar hanya dipercaya dari status server (halaman pesanan).
export function PayPage() {
  const { bookingId } = useParams();
  const { token } = useSession();
  const { status, booking, offsetMs, error, reload, cancel } = useBookingStatus(bookingId, { shouldPoll: pollPastDeadline, maxPollMs: EXPIRY_GRACE_POLL_MS });
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [pay, setPay] = useState({ phase: 'idle', message: null }); // idle | starting | waiting | redirecting
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  // Kembali dari halaman checkout lewat tombol back (bfcache): jangan terjebak pada "Mengalihkan…".
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) { setPay({ phase: 'idle', message: null }); reload(); } };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [reload]);

  async function doPay() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPay({ phase: 'starting', message: null });
    try {
      let { data: payment } = await startPayment(bookingId, { token, signal: controller.signal });
      for (let i = 0; i < CHECKOUT_WAIT.maxPolls && !payment.checkout && ['INITIATING', 'UNKNOWN'].includes(payment.status); i += 1) {
        setPay({ phase: 'waiting', message: null });
        await sleep(CHECKOUT_WAIT.pollMs, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        ({ data: payment } = await getPayment(bookingId, { token, signal: controller.signal }));
      }
      if (payment.checkout && isTrustedCheckoutUrl(payment.checkout.redirect_url)) {
        markPaying(bookingId);
        setPay({ phase: 'redirecting', message: null });
        navigation.goTo(payment.checkout.redirect_url);
        return;
      }
      if (payment.checkout) {
        setPay({ phase: 'idle', message: 'Alamat pembayaran tidak dikenali, jadi tidak dibuka. Hubungi petugas bila berulang.' });
      } else if (payment.status === 'SUCCESS') {
        reload(); // pembayaran sudah tercatat: status booking dari server yang menentukan layar berikutnya
        setPay({ phase: 'idle', message: null });
      } else {
        setPay({ phase: 'idle', message: payment.status === 'INITIATING' || payment.status === 'UNKNOWN'
          ? 'Halaman pembayaran belum siap. Coba lagi beberapa saat lagi; menekan "Bayar Sekarang" tidak akan membuat tagihan ganda.'
          : 'Pembayaran tidak dapat dilanjutkan untuk pesanan ini.' });
        reload();
      }
    } catch (e) {
      if (controller.signal.aborted) {
        return;
      }
      setPay({ phase: 'idle', message: e.code === 'PAYMENT_METHOD_UNSUPPORTED' ? 'Metode pembayaran belum tersedia. Coba lagi nanti.' : describeError(e) });
      if (['INVALID_STATE', 'NOT_FOUND'].includes(e.code)) {
        reload();
      }
    }
  }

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

  // Setelah pembayaran masuk, seluruh kelanjutan (verifikasi, konfirmasi, tiket) ditampilkan di halaman pesanan.
  if (['CONFIRMING', 'CONFIRMED', 'PAYMENT_EXCEPTION'].includes(state)) {
    return <Navigate to={`/pesanan/${booking.id}`} replace />;
  }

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
  const chip = { CREATING: 'Menahan kursi…', CLOSING: 'Membatalkan…', PENDING_PAYMENT: 'Menunggu pembayaran', }[state] || state;

  return (
    <div className="page pay-page">
      <Topbar title="Pembayaran" backTo="/cari" />
      <Stepper current={3} />
      <div className="card blue hold-card">
        <div className="blob" style={{ width: 180, height: 180, right: -50, top: -60, opacity: 0.2 }} />
        <span className="chip wait">{chip}</span>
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
      {error && <p className="form-error" role="alert">{describeError(error)}</p>}

      {(holding || state === 'CREATING') && (
        <div className="bottombar">
          {holding && (
            <>
              <button type="button" className="btn" onClick={doPay} disabled={pay.phase !== 'idle' || cancelling}>
                <Icon name="wallet" />
                {{ idle: 'Bayar Sekarang', starting: 'Menyiapkan pembayaran…', waiting: 'Menyiapkan pembayaran…', redirecting: 'Mengalihkan ke Midtrans…' }[pay.phase]}
              </button>
              {pay.message && <p className="form-error bar-error" role="alert">{pay.message}</p>}
              <p className="ssl"><Icon name="lock" className="sm" />Anda diarahkan ke halaman pembayaran aman Midtrans (Sandbox)</p>
            </>
          )}
          {cancelError && <p className="form-error" role="alert">{cancelError}</p>}
          {!confirming ? (
            <button type="button" className="btn ghost" style={{ marginTop: 10, height: 46 }} onClick={() => { setConfirming(true); setCancelError(null); }} disabled={cancelling || pay.phase !== 'idle'}>Batalkan Pesanan</button>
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
