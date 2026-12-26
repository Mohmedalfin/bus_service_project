import { useLayoutEffect, useRef } from 'react';
import { Brand, BRAND, formatDateTime, formatRupiah } from '@travel-booking/ui';
import { BOOKING_STATUS } from '../config/status.js';
import { addGroups, axisSteps, changeText, compact, COUNTS, paginate, shareText, tailHeight } from '../lib/report.js';

const A4_WIDTH = 794; // 210 mm pada 96 dpi
const LABEL = { booking_created: 'Pesanan dibuat', booking_confirmed: 'Pesanan terkonfirmasi', seats_sold: 'Kursi terjual', tickets_issued: 'Tiket terbit', checkins: 'Penumpang check-in' };
const HEAD = { booking_created: 'Pesanan', booking_confirmed: 'Terkonfirmasi', seats_sold: 'Kursi terjual', tickets_issued: 'Tiket', checkins: 'Check-in' };
const num = (n) => n.toLocaleString('id-ID');
const percent = ({ filled, capacity }) => `${capacity ? Math.round((filled / capacity) * 100) : 0}%`;

function Summary({ report: { total, before, column, previous } }) {
  return (
    <div className="rp-lead">
      <div>
        <span>Pembayaran terverifikasi</span>
        <strong>{formatRupiah(total.payment_gross_idr)}</strong>
        <small>{before ? `${changeText(total.payment_gross_idr, before.payment_gross_idr)} dibanding ${previous.title}` : `Belum ada data ${previous.title} untuk dibandingkan`}</small>
      </div>
      <table>
        <thead><tr><th scope="col">Ringkasan</th><th scope="col">{column}</th>{before && <><th scope="col">{previous.column}</th><th scope="col">Selisih</th></>}</tr></thead>
        <tbody>{COUNTS.map((key) => <tr key={key}><th scope="row">{LABEL[key]}</th><td>{num(total[key])}</td>{before && <><td>{num(before[key])}</td><td>{changeText(total[key], before[key])}</td></>}</tr>)}</tbody>
      </table>
    </div>
  );
}

function PaymentChart({ parts, annual }) {
  const values = parts.map((part) => (part.total ? part.total.payment_gross_idr : 0));
  const top = Math.max(...values);
  const peak = values.indexOf(top);
  const steps = axisSteps(top);
  const max = steps.at(-1);
  const summary = top ? `Tertinggi ${parts[peak].name}, ${formatRupiah(top)}.` : 'Tidak ada pembayaran pada periode ini.';
  return (
    <div className={`rp-chart${annual ? ' annual' : ''}`} role="img" aria-label={`Grafik pembayaran terverifikasi. ${summary}`}>
      <div className="rp-plot">
        {steps.map((value) => <span key={value} className="rp-grid" style={{ bottom: `${(value / max) * 100}%` }}><em>{value ? `Rp${compact(value)}` : '0'}</em></span>)}
        <div className="rp-bars">
          {parts.map((part, i) => (
            <div key={part.from} data-tip={part.future ? `${part.name}: belum berjalan` : `${part.name}: ${formatRupiah(values[i])}`} data-tip-pos="top">
              <i style={{ height: `${(values[i] / max) * 100}%` }}>{values[i] > 0 && (annual || i === peak) && <b>{annual ? '' : 'Rp'}{compact(values[i])}</b>}</i>
            </div>
          ))}
        </div>
      </div>
      <div className="rp-axis">{parts.map((part, i) => <span key={part.from}>{annual || i === 0 || (i + 1) % 5 === 0 ? part.label : ''}</span>)}</div>
    </div>
  );
}

function PeriodTable({ report: { rows, total, annual } }) {
  const cells = (t) => <>{COUNTS.map((key) => <td key={key}>{t ? num(t[key]) : '–'}</td>)}<td>{t ? formatRupiah(t.payment_gross_idr) : '–'}</td></>;
  return (
    <table>
      <thead><tr><th scope="col">{annual ? 'Bulan' : 'Tanggal'}</th>{COUNTS.map((key) => <th key={key} scope="col">{HEAD[key]}</th>)}<th scope="col">Pembayaran</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name} className={row.total ? undefined : 'future'}><th scope="row">{row.name}</th>{cells(row.total)}</tr>)}</tbody>
      <tfoot><tr><th scope="row">Jumlah</th>{cells(total)}</tr></tfoot>
    </table>
  );
}

function PerformanceTable({ title, heading, rows, sum, continued, last }) {
  const cells = (g) => <><td>{num(g.trips)}</td><td>{num(g.filled)}</td><td>{num(g.capacity)}</td><td>{percent(g)}</td><td>{formatRupiah(g.value)}</td></>;
  return (
    <>
      <h3>{title}{continued && <small>, lanjutan</small>}</h3>
      <table className="rp-perf">
        <thead><tr><th scope="col">{heading}</th><th scope="col">Berangkat</th><th scope="col">Terisi</th><th scope="col">Kapasitas</th><th scope="col">Okupansi</th><th scope="col">Nilai kursi</th></tr></thead>
        <tbody>{rows.map((g) => <tr key={g.id}><th scope="row"><div className="rp-name"><span>{g.name}</span><small>{g.code}</small></div></th>{cells(g)}</tr>)}</tbody>
        {last && <tfoot><tr><th scope="row">Jumlah</th>{cells(sum)}</tr></tfoot>}
      </table>
    </>
  );
}

function Closing({ report: { total, casesOpen, timeUnknown }, statuses }) {
  return (
    <>
      <div className="rp-two">
        <div>
          <h3>Hasil pesanan dibuat</h3>
          {statuses.length === 0 ? <p>Tidak ada pesanan pada periode ini.</p> : <table><tbody>{statuses.map(([key, { label }]) => <tr key={key}><th scope="row">{label}</th><td>{num(total.breakdown[key])}</td><td>{shareText(total.breakdown[key], total.booking_created)}</td></tr>)}</tbody></table>}
        </div>
        <div>
          <h3>Kasus pembayaran</h3>
          <table><tbody>
            <tr><th scope="row">Baru pada periode ini</th><td>{num(total.payment_cases_new)}</td></tr>
            <tr><th scope="row">Masih terbuka saat laporan dibuat</th><td>{num(casesOpen)}</td></tr>
            {timeUnknown > 0 && <tr><th scope="row">Pembayaran tanpa waktu pasti</th><td>{num(timeUnknown)}</td></tr>}
          </tbody></table>
        </div>
      </div>
      <h3>Cara membaca</h3>
      <ul className="rp-read">
        <li>Pembayaran adalah nilai kotor menurut waktu bayar, termasuk dana pada pesanan bermasalah. Ini bukan pendapatan bersih.</li>
        <li>Pesanan dihitung menurut waktu dibuat, kursi terjual dan kinerja menurut waktu berangkat. Karena itu nilai kursi tidak harus sama dengan pembayaran.</li>
        <li>Kinerja rute dan armada hanya menghitung perjalanan yang sudah berangkat. Nilai kursi adalah kursi terisi dikali harga jadwal.</li>
        {timeUnknown > 0 && <li>Pembayaran tanpa waktu pasti berhasil di Midtrans, tetapi tidak masuk periode mana pun karena waktu bayarnya tidak diketahui.</li>}
        <li>Seluruh waktu memakai WIB. Laporan ini tidak memuat data pribadi pelanggan.</li>
      </ul>
    </>
  );
}

// Kertas A4 pada ukuran sebenarnya, diperkecil agar muat di layar; PDF dicetak dari elemen yang sama (AD-14).
export function ReportPaper({ report, pages, author }) {
  const box = useRef(null);
  const sheets = useRef(null);
  useLayoutEffect(() => {
    const fit = () => { sheets.current.style.zoom = Math.min(1, box.current.clientWidth / A4_WIDTH) || 1; };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const { kind, title, annual, running, madeAt, previous } = report;
  const count = pages.length + 1;
  const made = formatDateTime(madeAt);
  const footer = (page) => <footer><span>{BRAND.lead}{BRAND.accent}, laporan {kind} {title.replace('Tahun ', '')}</span><span>Halaman {page} dari {count}</span></footer>;
  return (
    <div className="paper" ref={box} role="region" aria-label={`Pratinjau laporan ${title}`}>
      <style>{'@page { size: A4; margin: 0; }'}</style>
      <div className="paper-in" ref={sheets}>
        <article className={`sheet${annual ? ' tight' : ''}`} aria-label="Halaman 1">
          <header><Brand /><p>Dibuat {made}<br />oleh {author}</p></header>
          <h2>Laporan {kind} operasional<b>{title}</b></h2>
          {running && <p className="rp-note">Periode masih berjalan. Angka dihitung sampai {made} dan masih akan berubah. Pembandingnya {previous.title}, dengan jumlah hari yang sama.</p>}
          <Summary report={report} />
          <h3>Pembayaran per {annual ? 'bulan' : 'hari'}</h3>
          <PaymentChart parts={report.parts} annual={annual} />
          <h3>Rincian per {annual ? 'bulan' : 'minggu'}</h3>
          <PeriodTable report={report} />
          {footer(1)}
        </article>
        {pages.map(({ tables, statuses }, i) => (
          <article key={i} className="sheet" aria-label={`Halaman ${i + 2}`}>
            {tables.map((table) => <PerformanceTable key={table.title} {...table} />)}
            {i === 0 && report.routes.length === 0 && <><h3>Kinerja rute dan armada</h3><p>Tidak ada perjalanan yang sudah berangkat pada periode ini.</p></>}
            {statuses && <Closing report={report} statuses={statuses} />}
            {footer(i + 2)}
          </article>
        ))}
      </div>
    </div>
  );
}

// Halaman kedua dan seterusnya: kinerja, lalu bagian penutup di halaman terakhir.
export function layoutPages({ routes, fleets, total }) {
  const statuses = Object.entries(BOOKING_STATUS).filter(([key]) => total.breakdown[key] > 0);
  const tables = [{ title: 'Kinerja rute', heading: 'Rute', rows: routes, sum: addGroups(routes) }, { title: 'Kinerja armada', heading: 'Armada', rows: fleets, sum: addGroups(fleets) }];
  const pages = paginate(tables, tailHeight(statuses.length));
  return pages.map((list, i) => ({ tables: list, statuses: i === pages.length - 1 ? statuses : null }));
}
