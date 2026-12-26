import { Link } from 'react-router-dom';
import { Alert, Badge, bookingCode, formatDateTime, formatRupiah } from '@travel-booking/ui';
import { CASE_STATUS, PAYMENT_STATUS, reasonOf } from '../config/status.js';

const when = (iso, empty) => (iso ? formatDateTime(iso) : empty);
export const paidText = (p) => when(p.paid_at, p.status === 'SUCCESS' ? 'Waktunya belum pasti' : 'Belum');
const UNSURE = {
  UNKNOWN: 'Jawaban Midtrans belum pasti. Sistem memeriksanya lagi, dan pesanan tidak dikonfirmasi sebelum statusnya jelas.',
  INITIATING: 'Halaman pembayaran sedang disiapkan. Belum ada jawaban dari Midtrans.'
};

function Lead({ amount, status: { label, tone }, children }) {
  return <div className="lead"><Badge tone={tone}>{label}</Badge><p className="big">{amount === null ? 'Nominal tidak diketahui' : formatRupiah(amount)}</p>{children}</div>;
}

export function PaymentDetail({ payment: p }) {
  return (
    <>
      <Lead amount={p.amount} status={PAYMENT_STATUS[p.status]} />
      {UNSURE[p.status] && <Alert>{UNSURE[p.status]}</Alert>}
      <dl className="dl">
        <div><dt>Pesanan</dt><dd><Link to={`/pesanan/${p.booking_id}`}>{bookingCode(p.booking_id)}</Link></dd></div>
        <div><dt>Batas bayar</dt><dd>{formatDateTime(p.booking_expires_at)}</dd></div>
        <div><dt>Dibayar</dt><dd>{paidText(p)}</dd></div>
        <div><dt>Terakhir dipastikan</dt><dd>{when(p.verified_at, 'Belum')}</dd></div>
        <div><dt>Status di Midtrans</dt><dd>{p.provider_status || 'Tidak ada'}</dd></div>
        <div><dt>Nomor order Midtrans</dt><dd>{p.provider_order_id}</dd></div>
        <div><dt>ID transaksi Midtrans</dt><dd>{p.provider_transaction_id || 'Tidak ada'}</dd></div>
      </dl>
    </>
  );
}

export function CaseDetail({ item: c }) {
  return (
    <>
      <Lead amount={c.amount} status={CASE_STATUS[c.status]}><p className="muted">{reasonOf(c.reason).text}</p></Lead>
      <dl className="dl">
        <div><dt>Pesanan</dt><dd><Link to={`/pesanan/${c.booking_id}`}>{bookingCode(c.booking_id)}</Link></dd></div>
        {c.payment_id && <div><dt>Transaksi</dt><dd><Link to={`/pembayaran/transaksi/${c.payment_id}`}>Lihat transaksi</Link></dd></div>}
        <div><dt>Terdeteksi</dt><dd>{formatDateTime(c.detected_at)}</dd></div>
      </dl>
      {c.status !== 'RESOLVED' && <Alert>Halaman ini hanya untuk melihat. Pengembalian dana diselesaikan di luar aplikasi, dan kasus belum dapat ditutup dari sini.</Alert>}
    </>
  );
}
