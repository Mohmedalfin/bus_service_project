import { useSearchParams } from 'react-router-dom';
import { Button, formatTime, IconButton, OptionBar, Skeleton, StateMessage, useAsync, wibDateKey } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { forgetReport, loadReport } from '../api/reports.js';
import { layoutPages, ReportPaper } from '../components/ReportPaper.jsx';
import { useNow } from '../hooks/useNow.js';
import { FIRST_YEAR, MONTHS, moveSelection, planReport, readSelection, toParams } from '../lib/report.js';
import { useSession } from '../session/SessionProvider.jsx';

// Browser memakai judul dokumen sebagai nama file PDF.
function printAs(file) {
  const title = document.title;
  document.title = file;
  window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
  window.print();
}

function PeriodPicker({ selection, today, onChange }) {
  const { kind, year, month } = selection;
  const [thisYear, thisMonth] = today.split('-').map(Number);
  const move = (changes) => onChange(moveSelection(selection, changes, today));
  return (
    <>
      <OptionBar label="Jenis laporan" items={[['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(([key, label]) => ({ key, label, active: key === kind, onSelect: () => move({ kind: key }) }))} />
      <div className="year-step" role="group" aria-label="Tahun">
        <IconButton icon="prev" label="Tahun sebelumnya" disabled={year <= FIRST_YEAR} onClick={() => move({ year: year - 1 })} />
        <b aria-live="polite">{year}</b>
        <IconButton icon="chev" label="Tahun berikutnya" disabled={year >= thisYear} onClick={() => move({ year: year + 1 })} />
      </div>
      {kind === 'bulanan' && (
        <div className="months" role="group" aria-label="Bulan">
          {MONTHS.map((name, i) => <button key={name} type="button" className={i + 1 === month ? 'on' : ''} aria-pressed={i + 1 === month} aria-label={`${name.slice(0, 3)} ${year}`} disabled={year === thisYear && i + 1 > thisMonth} onClick={() => move({ month: i + 1 })}>{name.slice(0, 3)}</button>)}
        </div>
      )}
    </>
  );
}

// A9 · Laporan bulanan dan tahunan (PUB-46, 18).
export function ReportPage() {
  const { token, user } = useSession();
  const [params, setParams] = useSearchParams();
  const today = wibDateKey(new Date(useNow()));
  const selection = readSelection(params, today);
  const plan = planReport(selection, today);
  const { status, data, error, reload } = useAsync((signal) => loadReport(plan, { token, signal }), [plan.key, plan.to]);
  const report = status === 'success' ? data : null;
  const pages = report && !report.empty ? layoutPages(report) : null;
  const refresh = () => { forgetReport(plan.key); reload(); };
  return (
    <>
      <div className="head"><h1 className="title page-title"><b>Laporan</b></h1></div>
      <div className={`report-cols${pages ? '' : ' even'}`}>
        <section className="panel report-side" aria-label="Periode laporan">
          <div className="report-side-head"><h2 className="heading">Periode</h2><IconButton icon="refresh" label="Muat ulang laporan" disabled={status === 'loading'} onClick={refresh} /></div>
          <PeriodPicker selection={selection} today={today} onChange={(next) => setParams(toParams(next))} />
          <Button block icon="download" disabled={!pages} onClick={() => printAs(plan.file)}>Simpan PDF</Button>
          {pages && <p className="muted small">{pages.length + 1} halaman A4, data pukul {formatTime(report.madeAt)} WIB<br />{plan.file}.pdf<br />Pada dialog cetak, pilih &quot;Simpan sebagai PDF&quot;.</p>}
        </section>
        {status === 'loading' && <Skeleton height={480} label={`Memuat laporan ${plan.title}`} />}
        {status === 'error' && <section className="panel"><StateMessage icon="alert" title="Laporan belum lengkap" action={<Button variant="secondary" icon="refresh" onClick={refresh}>Muat Ulang</Button>}>{describeError(error)}</StateMessage></section>}
        {report?.empty && <section className="panel"><StateMessage icon="report" title={`Belum ada data ${plan.title.replace('Tahun', 'tahun')}`}>Tidak ada pesanan atau perjalanan pada periode ini. Pilih periode lain.</StateMessage></section>}
        {pages && <ReportPaper key={plan.key} report={report} pages={pages} author={user.full_name} />}
      </div>
    </>
  );
}
