import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Badge, bookingCode, Button, formatDateTime, formatRupiah, OptionBar, Select, StateMessage } from '@travel-booking/ui';
import { getCase, getPayment, listCases, listPayments } from '../api/orders.js';
import { DetailDrawer } from '../components/DetailDrawer.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { CaseDetail, paidText, PaymentDetail } from '../components/PaymentDetail.jsx';
import { PeriodFilter } from '../components/PeriodFilter.jsx';
import { CASE_STATUS, PAYMENT_STATUS, reasonOf } from '../config/status.js';
import { useLiveRefresh } from '../hooks/useLiveRefresh.js';
import { useListFilter } from '../hooks/useListFilter.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { toInstants } from '../lib/period.js';
import { NotFoundPage } from './NotFoundPage.jsx';

function PaymentTable({ items, search }) {
  return (
    <table className="rows">
      <thead><tr><th>Pesanan</th><th>Dibayar</th><th>Batas bayar</th><th className="hide-m">Status di Midtrans</th><th className="act">Nominal</th><th>Status</th></tr></thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.id} className="linked">
            <td className="code"><Link to={{ pathname: `/pembayaran/transaksi/${p.id}`, search }}><b>{bookingCode(p.booking_id)}</b></Link></td>
            <td>{p.paid_at ? formatDateTime(p.paid_at) : <span className="muted">{paidText(p) === 'Belum' ? 'Belum dibayar' : paidText(p)}</span>}</td>
            <td className="hide-s">{formatDateTime(p.booking_expires_at)}</td>
            <td className="hide-m">{p.provider_status || <span className="muted">Tidak ada</span>}</td>
            <td className="act"><b>{formatRupiah(p.amount)}</b></td>
            <td className="st-cell"><Badge tone={PAYMENT_STATUS[p.status].tone}>{PAYMENT_STATUS[p.status].label}</Badge></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CaseTable({ items, search }) {
  return (
    <table className="rows">
      <thead><tr><th>Masalah</th><th>Pesanan</th><th>Terdeteksi</th><th className="act">Nominal</th><th>Status</th></tr></thead>
      <tbody>
        {items.map((c) => (
          <tr key={c.id} className="linked">
            <td><Link to={{ pathname: `/pembayaran/kasus/${c.id}`, search }}><b>{reasonOf(c.reason).label}</b></Link></td>
            <td>{bookingCode(c.booking_id)}</td>
            <td>{formatDateTime(c.detected_at)}</td>
            <td className="act">{c.amount === null ? <span className="muted">Tidak diketahui</span> : <b>{formatRupiah(c.amount)}</b>}</td>
            <td className="st-cell"><Badge tone={CASE_STATUS[c.status].tone}>{CASE_STATUS[c.status].label}</Badge></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Dibuka tanpa batas tanggal supaya data lama tidak dikira tidak ada; urutannya terbaru lebih dulu.
const TABS = {
  transaksi: {
    label: 'Transaksi', dateLabel: 'Tanggal transaksi dibuat', statuses: PAYMENT_STATUS, defaultPeriod: 'semua', load: listPayments, Table: PaymentTable, icon: 'wallet',
    listLabel: 'Daftar transaksi', none: 'Belum ada transaksi', noMatch: 'Tidak ada transaksi yang cocok',
    detail: { load: getPayment, label: 'Transaksi', title: () => 'Transaksi', children: (item) => <PaymentDetail payment={item} /> }
  },
  kasus: {
    label: 'Kasus', dateLabel: 'Tanggal terdeteksi', statuses: CASE_STATUS, defaultPeriod: 'semua', load: listCases, Table: CaseTable, icon: 'check',
    listLabel: 'Daftar kasus', none: 'Belum ada kasus pembayaran', noMatch: 'Tidak ada kasus yang cocok',
    detail: { load: getCase, label: 'Kasus', title: (item) => (item ? reasonOf(item.reason).label : 'Kasus pembayaran'), children: (item) => <CaseDetail item={item} /> }
  }
};

function PaymentPanel({ tabKey, id }) {
  const tab = TABS[tabKey];
  const { search } = useLocation();
  const navigate = useNavigate();
  const filter = useListFilter({ statuses: Object.keys(tab.statuses), defaultPeriod: tab.defaultPeriod });
  const { status, dates } = filter;
  const list = usePagedList((options) => tab.load({ ...options, ...toInstants(dates), status }), [dates.from, dates.to, status]);
  useLiveRefresh(list.refresh);
  const { cases: { label: openCases } } = useOutletContext();
  return (
    <>
      <div className="toolbar">
        <OptionBar label="Jenis data" items={Object.entries(TABS).map(([key, { label }]) => ({ key, label: key === 'kasus' && openCases ? `${label} (${openCases})` : label, active: key === tabKey, current: 'page', to: `/pembayaran/${key}` }))} />
        <div className="end">
          <div className="pill"><Select label="Status" value={status} align="end" onChange={filter.setStatus} options={[{ value: '', label: 'Semua status' }, ...Object.entries(tab.statuses).map(([value, { label }]) => ({ value, label }))]} /></div>
          <PeriodFilter label={tab.dateLabel} filter={filter} />
        </div>
      </div>
      <PagedList list={list} label={tab.listLabel} empty={<StateMessage icon={tab.icon} title={filter.narrowed ? tab.noMatch : tab.none} action={filter.narrowed && <Button variant="secondary" onClick={filter.showAll}>Tampilkan Semua</Button>}>{filter.narrowed && 'Ubah status atau tanggal untuk melihat yang lain.'}</StateMessage>}>
        {(items) => <tab.Table items={items} search={search} />}
      </PagedList>
      <DetailDrawer id={id} {...tab.detail} onClose={() => navigate({ pathname: `/pembayaran/${tabKey}`, search })} />
    </>
  );
}

// A6 · Pembayaran (PUB-34 sampai 37), hanya baca.
export function PaymentsPage() {
  const { tab = 'transaksi', id } = useParams();
  if (!Object.hasOwn(TABS, tab)) {
    return <NotFoundPage />;
  }
  return (
    <>
      <div className="head"><h1 className="title page-title"><b>Pembayaran</b></h1></div>
      <PaymentPanel key={tab} tabKey={tab} id={id} />
    </>
  );
}
