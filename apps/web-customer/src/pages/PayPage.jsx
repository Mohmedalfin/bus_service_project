import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { getPayment, startPayment } from '../api/payments.js';
import { markPaying, peekPayingMarker } from '../booking/paymentMarker.js';
import { isTrustedCheckoutUrl, navigation } from '../lib/checkoutUrl.js';
import { snapCheckout } from '../lib/snapCheckout.js';
import { useSession } from '../session/SessionProvider.jsx';
import { bookingCode } from '../booking/bookingCode.js';
import { Alert, Badge, Button, ConfirmDialog, formatRupiah, formatTime, Icon, Skeleton, StateMessage } from '@travel-booking/ui';
import { Stepper } from '../components/Stepper.jsx';
import { useBookingStatus } from '../hooks/useBookingStatus.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { PageHeader } from '../layout/PageHeader.jsx';

// Penantian checkout saat PUB-32 membalas 202 (INITIATING/UNKNOWN): baca PUB-33 sampai checkout siap.
export const CHECKOUT_WAIT = { pollMs: 2000, maxPolls: 30 };
const sleep = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); });
});

const pad = (n) => String(n ?? 0).padStart(2, '0');

const TERMINAL = {
  EXPIRED: { icon: 'clock', title: 'Waktu pembayaran habis', body: 'Pesanan kedaluwarsa dan kursi dilepas. Anda dapat memesan ulang bila kursi masih tersedia.' },
  CANCELLED: { icon: 'close', title: 'Pesanan dibatalkan', body: 'Kursi telah dilepas. Tidak ada pembayaran yang diproses.' },
  FAILED: { icon: 'alert', title: 'Pesanan tidak dapat dibuat', body: 'Kursi tidak berhasil ditahan, jadi tidak ada tagihan. Silakan pilih kursi lagi.' }
};

// Backend baru menandai EXPIRED setelah pemindaian deadline berikutnya (bisa puluhan detik setelah expires_at):
// begitu hitung mundur habis dan server masih PENDING_PAYMENT, terus pantau sampai server memutuskan (FE-04, FE-12).
const EXPIRY_GRACE_POLL_MS = 3 * 60 * 1000;
const pollPastDeadline = (booking, offsetMs) => ['CREATING', 'CLOSING'].includes(booking.status)
  || (booking.status === 'PENDING_PAYMENT'
    && (peekPayingMarker() === booking.id || Date.parse(booking.expires_at) <= Date.now() + offsetMs));

function Countdown({ booking, offsetMs, onExpire }) {
  const { minutes, seconds } = useCountdown(booking.expires_at, offsetMs, onExpire);
  return (
    <div className="countdown" role="timer" aria-label={`Sisa waktu ${minutes} menit ${seconds} detik`}>
      <span><b>{pad(minutes)}</b> menit</span><span><b>{pad(seconds)}</b> detik</span>
    </div>
  );
}

// Layar 06 · Hold kursi & menunggu pembayaran (PUB-30, PUB-31, PUB-32). Hasil bayar hanya dipercaya dari status server (halaman pesanan).
export function PayPage() {
  const { bookingId } = useParams();
  const { token } = useSession();
  const { status, booking, offsetMs, error, reload, cancel } = useBookingStatus(bookingId, {
    shouldPoll: pollPastDeadline,
    maxPollMs: peekPayingMarker() === bookingId ? 20 * 60 * 1000 : EXPIRY_GRACE_POLL_MS
  });
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [pay, setPay] = useState({ phase: 'idle', message: null }); // idle | starting | waiting | redirecting
  const abortRef = useRef(null);

  useEffect(() => () => { abortRef.current?.abort(); snapCheckout.close(); }, []);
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
        if (snapCheckout.enabled && payment.checkout.snap_token) {
          setPay({ phase: 'popup', message: null });
          const opened = await snapCheckout.open(payment.checkout.snap_token, () => {
            if (!controller.signal.aborted) {
              setPay({ phase: 'idle', message: null });
              reload();
            }
          }, controller.signal).then(() => true, () => false);
          if (controller.signal.aborted) {
            return;
          }
          if (opened) {
            reload();
            return;
          }
          // snap.js diblokir atau jaringan putus: lanjut ke halaman Midtrans dengan transaksi yang sama.
        }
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
      <div className="page page-flow">
        <PageHeader title="Pembayaran" backTo="/pesanan" />
        <StateMessage icon="alert" role="alert" title="Pesanan belum dapat ditampilkan" action={missing ? <Button variant="secondary" to="/cari">Cari jadwal</Button> : <Button variant="secondary" onClick={reload}>Coba lagi</Button>}>
          {missing ? 'Pesanan tidak ditemukan.' : describeError(error)}
        </StateMessage>
      </div>
    );
  }
  if (!booking) {
    return <div className="page page-flow"><PageHeader title="Pembayaran" backTo="/pesanan" /><Stepper current={3} /><Skeleton height={220} label="Memuat pesanan" /></div>;
  }

  const code = bookingCode(booking.id);
  const state = booking.status;

  // Setelah pembayaran masuk, seluruh kelanjutan (verifikasi, konfirmasi, tiket) ditampilkan di halaman pesanan.
  if (['CONFIRMING', 'CONFIRMED', 'PAYMENT_EXCEPTION'].includes(state)) {
    return <Navigate to={`/pesanan/${booking.id}`} replace />;
  }

  if (TERMINAL[state]) {
    return (
      <div className="page page-flow">
        <PageHeader title="Pesanan" subtitle={code} backTo="/pesanan" />
        <StateMessage icon={TERMINAL[state].icon} role="status" title={TERMINAL[state].title} action={<><Button to={`/trip/${booking.schedule_id}/kursi?pax=${booking.seat_count}`}>Pilih kursi lagi</Button><Button variant="secondary" to="/cari">Cari jadwal lain</Button></>}>{TERMINAL[state].body}</StateMessage>
      </div>
    );
  }

  const waiting = state === 'CREATING' || state === 'CLOSING';
  const holding = state === 'PENDING_PAYMENT';
  const label = { CREATING: 'Menahan kursi…', CLOSING: 'Membatalkan…', PENDING_PAYMENT: 'Menunggu pembayaran' }[state] || state;

  return (
    <div className="page page-flow">
      <PageHeader title="Pembayaran" backTo="/pesanan" />
      <Stepper current={3} />
      <div className="flow">
        <div className="flow-main stack">
          <section className="hold">
            <Badge tone="wait">{label}</Badge>
            {holding && <><p>Selesaikan dalam</p><Countdown booking={booking} offsetMs={offsetMs} onExpire={reload} /><p className="small">Batas waktu {formatTime(booking.expires_at)} WIB</p></>}
            {waiting && <p aria-live="polite">{state === 'CREATING' ? 'Sedang menahan kursi Anda. Jangan tutup halaman ini.' : 'Sedang membatalkan dan melepas kursi.'}</p>}
          </section>
          <section className="card">
            <h2 className="heading">Rincian pesanan</h2>
            <dl className="details">
              <div><dt>Kode booking</dt><dd>{code}</dd></div>
              <div><dt>Jumlah kursi</dt><dd>{booking.seat_count} kursi{booking.unit_price !== null ? ` × ${formatRupiah(booking.unit_price)}` : ''}</dd></div>
              {booking.total_amount !== null && <div className="details-total"><dt>Total pembayaran</dt><dd className="price">{formatRupiah(booking.total_amount)}</dd></div>}
            </dl>
          </section>
          {holding && <p className="muted small page-note">Kursi dilepas hanya setelah sistem memastikan tidak ada pembayaran yang masuk.</p>}
          {error && <Alert tone="bad" role="alert">{describeError(error)}</Alert>}
        </div>

        {holding && (
          <aside className="action-bar" aria-label="Tindakan pembayaran">
            {pay.message && <Alert tone="bad" role="alert">{pay.message}</Alert>}
            <Button block icon="wallet" onClick={doPay} loading={pay.phase !== 'idle'} disabled={cancelling}>
              {{ idle: 'Bayar Sekarang', starting: 'Menyiapkan pembayaran…', waiting: 'Menyiapkan pembayaran…', popup: 'Pembayaran dibuka…', redirecting: 'Mengalihkan ke Midtrans…' }[pay.phase]}
            </Button>
            <p className="muted small secure-note"><Icon name="lock" className="sm" />Pembayaran aman melalui Midtrans Sandbox</p>
            <Button variant="plain" block className="btn-danger-text" onClick={() => { setConfirming(true); setCancelError(null); }} disabled={cancelling || pay.phase !== 'idle'}>Batalkan Pesanan</Button>
          </aside>
        )}
      </div>
      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={doCancel} title="Batalkan pesanan ini?" confirmLabel="Ya, batalkan" busyLabel="Membatalkan…" cancelLabel="Kembali" busy={cancelling} error={cancelError}>
        Kursi akan dilepas dan tidak dapat dikembalikan.
      </ConfirmDialog>
    </div>
  );
}
