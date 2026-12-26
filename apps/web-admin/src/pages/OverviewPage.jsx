import { Fragment } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Alert, Badge, bookingCode, Button, dayDifference, formatRupiah, formatTime, Icon, IconButton, OptionBar, Skeleton, StateMessage, useAsync, wibDateKey } from '@travel-booking/ui';
import { getDashboard } from '../api/reports.js';
import { listAll } from '../api/resource.js';
import { listSchedules } from '../api/schedules.js';
import { PanelFailure } from '../components/PanelFailure.jsx';
import { BOOKING_STATUS, reasonOf, SCHEDULE_STATUS } from '../config/status.js';
import { useListFilter } from '../hooks/useListFilter.js';
import { useNow } from '../hooks/useNow.js';
import { periodDates } from '../lib/period.js';
import { DAY_MS, dayStart, filled, shortDateOf } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';

const PERIODS = [['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari']];
const SOURCE = { booking: 'pesanan', transport: 'kursi', payment: 'pembayaran', ticket: 'tiket' };
const DRAFT_AHEAD_MS = 1.5 * DAY_MS; // draf yang berangkat sebelum besok malam masih sempat diterbitkan
const CASES_SHOWN = 3; // kasus belum dapat ditutup (G-01), jadi daftarnya tidak boleh mendesak hal lain

const count = (n) => n.toLocaleString('id-ID');

function Figure({ label, value, format = count, note }) {
  const missing = value === null;
  return <div><dt>{label}</dt><dd className={missing ? 'na' : undefined}>{missing ? 'Tidak tersedia' : format(value)}{!missing && note && <small>{note}</small>}</dd></div>;
}

function Figures({ metrics: m, busy }) {
  const unknown = m.payment_success_time_unknown;
  return (
    <dl className="panel figures" aria-busy={busy || undefined}>
      <Figure label="Pembayaran terverifikasi" value={m.payment_gross_idr} format={formatRupiah} note={unknown ? `${count(unknown)} pembayaran tanpa waktu pasti tidak dihitung` : 'Kotor, menurut waktu bayar'} />
      <Figure label="Pesanan dibuat" value={m.booking_created} />
      <Figure label="Terkonfirmasi" value={m.booking_confirmed} />
      <Figure label="Kursi terjual" value={m.seats_sold} note="Menurut waktu berangkat" />
      <Figure label="Tiket terbit" value={m.tickets_issued} />
      <Figure label="Sudah check-in" value={m.checkins} />
    </dl>
  );
}

function StatusBars({ breakdown }) {
  if (!breakdown) {
    return <p className="pad muted">Tidak tersedia</p>;
  }
  const rows = Object.entries(BOOKING_STATUS).map(([key, { label }]) => ({ key, label, n: breakdown[key] })).filter((row) => row.n > 0);
  if (rows.length === 0) {
    return <p className="pad muted">Belum ada pesanan pada periode ini.</p>;
  }
  const max = Math.max(...rows.map((row) => row.n));
  return <dl className="bars">{rows.map(({ key, label, n }) => <div key={key}><dt>{label}</dt><dd>{count(n)}</dd><i style={{ '--v': `${(n / max) * 100}%` }} aria-hidden="true" /></div>)}</dl>;
}

function Departures({ trips, now }) {
  if (trips.length === 0) {
    return <StateMessage icon="bus" headingLevel="h3" title="Tidak ada keberangkatan hari ini" action={<Button size="sm" variant="secondary" to="/jadwal">Buka Jadwal</Button>} />;
  }
  const next = trips.find((t) => Date.parse(t.departure_at) >= now);
  return (
    <ul>
      {trips.map((t) => (
        <Fragment key={t.schedule_id}>
          {t === next && <li className="now-row">Sekarang {formatTime(now)}</li>}
          <li>
            <Link className={`dep${Date.parse(t.departure_at) < now ? ' past' : ''}`} to={`/jadwal/${t.schedule_id}`}>
              <span className="dep-time">{formatTime(t.departure_at)}</span>
              <span className="dep-route"><b>{t.origin_city} ke {t.destination_city}</b><small><span className="compact">{t.fleet_name}, </span>{t.boarding_point}</small></span>
              <span className="dep-fleet"><b>{t.fleet_name}</b><small>{t.fleet_code}</small></span>
              <span className="meter" style={{ '--v': `${(filled(t) / t.capacity) * 100}%` }}><span>{filled(t)} dari {t.capacity} terisi</span><i aria-hidden="true" /></span>
              <Badge tone={SCHEDULE_STATUS[t.status].tone}>{SCHEDULE_STATUS[t.status].label}</Badge>
            </Link>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

function TodoItem({ to, icon, tone, title, children }) {
  return <li><Link to={to}><Icon name={icon} className={`tone-${tone}`} /><span><b>{title}</b><small>{children}</small></span><Icon name="chev" className="sm" /></Link></li>;
}

const departsOn = (t, now) => ['hari ini', 'besok'][dayDifference(now, t.departure_at)] || shortDateOf(t.departure_at);

function Todo({ schedules, cases, now }) {
  const drafts = (schedules.data || []).filter((t) => t.status === 'DRAFT' && Date.parse(t.departure_at) > now);
  const open = cases.items || [];
  const settled = schedules.data && cases.items;
  return (
    <section className="panel todo" aria-label="Perlu ditangani">
      <div className="panel-head"><h2 className="heading">Perlu ditangani</h2></div>
      {settled && drafts.length + open.length === 0 && <StateMessage icon="check" headingLevel="h3" title="Semua sudah ditangani">Tidak ada draf yang segera berangkat atau kasus pembayaran terbuka.</StateMessage>}
      <ul>
        {drafts.map((t) => <TodoItem key={t.schedule_id} to={`/jadwal/${t.schedule_id}`} icon="clock" tone="wait" title={`Draf berangkat ${departsOn(t, now)} ${formatTime(t.departure_at)}`}>{t.origin_city} ke {t.destination_city}, belum dijual</TodoItem>)}
        {open.slice(0, CASES_SHOWN).map((c) => <TodoItem key={c.id} to={`/pembayaran/kasus/${c.id}`} icon="alert" tone="bad" title={reasonOf(c.reason).label}>{bookingCode(c.booking_id)}{c.amount !== null && `, ${formatRupiah(c.amount)}`}</TodoItem>)}
        {open.length > CASES_SHOWN && <li><Link className="more" to="/pembayaran/kasus">Lihat semua {cases.label} kasus</Link></li>}
      </ul>
      {cases.status === 'error' && <PanelFailure title="Kasus pembayaran tidak dapat dimuat" error={cases.error} reload={cases.reload} />}
      {schedules.status === 'error' && <PanelFailure title="Draf jadwal tidak dapat dimuat" error={schedules.error} reload={schedules.reload} />}
      {!settled && cases.status !== 'error' && schedules.status !== 'error' && <Skeleton height={96} label="Memuat hal yang perlu ditangani" className="pad" />}
    </section>
  );
}

// A2 · Ringkasan (PUB-46, 18, 36).
export function OverviewPage() {
  const { token } = useSession();
  const { cases } = useOutletContext();
  const now = useNow();
  const today = wibDateKey(new Date(now));
  const filter = useListFilter({ statuses: [], defaultPeriod: 'hari' });
  const period = PERIODS.some(([key]) => key === filter.period) ? filter.period : 'hari';
  const dashboard = useAsync(async (signal) => ({ ...(await getDashboard(periodDates(period, today), { token, signal })), at: Date.now() }), [period, today]);
  const schedules = useAsync((signal) => listAll(listSchedules, { token, signal, from: new Date(dayStart(today)).toISOString(), to: new Date(Date.now() + DRAFT_AHEAD_MS).toISOString() }), [today]);
  const { data } = dashboard;
  const missing = data?.partial ? Object.keys(SOURCE).filter((key) => data.sources[key].status === 'UNAVAILABLE').map((key) => SOURCE[key]) : [];
  const trips = schedules.data?.filter((t) => t.status !== 'CANCELLED' && wibDateKey(new Date(t.departure_at)) === today);
  const reload = () => [dashboard, schedules, cases].forEach((part) => part.reload());
  return (
    <>
      <div className="head">
        <h1 className="title page-title"><b>Ringkasan</b></h1>
        <div className="head-end">
          {data && <span className="muted small">Per {formatTime(data.at)} WIB</span>}
          <OptionBar label="Periode" items={PERIODS.map(([key, label]) => ({ key, label, active: key === period, onSelect: () => filter.setPeriod(key) }))} />
          <IconButton icon="refresh" label="Muat ulang" onClick={reload} />
        </div>
      </div>
      {missing.length > 0 && <div className="notice"><Alert tone="wait">Data {missing.join(' dan ')} sedang tidak tersedia. Angka lain tetap berlaku.</Alert></div>}
      {dashboard.status === 'error' && <section className="panel notice"><PanelFailure headingLevel="h2" title="Angka ringkasan tidak dapat dimuat" error={dashboard.error} reload={dashboard.reload} /></section>}
      {data && <Figures metrics={data.metrics} busy={dashboard.status === 'loading'} />}
      {!data && dashboard.status === 'loading' && <Skeleton height={104} label="Memuat angka ringkasan" className="notice" />}
      <div className="cols even">
        <section className="panel" aria-label="Keberangkatan hari ini">
          <div className="panel-head"><h2 className="heading">Keberangkatan hari ini</h2><Button size="sm" variant="plain" to="/jadwal">Buka papan</Button></div>
          {trips && <Departures trips={trips} now={now} />}
          {!trips && schedules.status === 'loading' && <Skeleton rows={2} height={72} label="Memuat keberangkatan" className="pad" />}
          {schedules.status === 'error' && <PanelFailure title="Keberangkatan tidak dapat dimuat" error={schedules.error} reload={schedules.reload} />}
        </section>
        <Todo schedules={schedules} cases={cases} now={now} />
      </div>
      {data && <section className="panel" aria-label="Status pesanan dibuat"><div className="panel-head"><h2 className="heading">Status pesanan dibuat</h2></div><StatusBars breakdown={data.metrics.booking_status_breakdown} /></section>}
    </>
  );
}
