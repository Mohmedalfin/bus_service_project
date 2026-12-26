import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, Button, DateField, IconButton, isDateKey, OptionBar, Select, Skeleton, StateMessage, useAsync, useIsWide, useMediaQuery, useToast, wibDateKey } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { listFleets } from '../api/masters.js';
import { listAll } from '../api/resource.js';
import { listSchedules } from '../api/schedules.js';
import { ScheduleBoard } from '../components/ScheduleBoard.jsx';
import { ScheduleForm } from '../components/ScheduleForm.jsx';
import { ScheduleList } from '../components/ScheduleList.jsx';
import { SCHEDULE_STATUS } from '../config/status.js';
import { useNow } from '../hooks/useNow.js';
import { dayStart, rangeLabel } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';

const SPANS = [{ value: '3', label: '3 hari' }, { value: '7', label: '7 hari' }];
const LOOKBACK_DAYS = 7; // `from` menyaring waktu berangkat, jadi perjalanan yang masih berlangsung diambil dari hari-hari sebelumnya (AD-03)
const EARLIEST = '2020-01-01';

const statusOptions = (withCancelled) => [
  { value: '', label: 'Semua status' },
  ...Object.entries(SCHEDULE_STATUS).filter(([key]) => withCancelled || key !== 'CANCELLED').map(([value, { label }]) => ({ value, label }))
];

function BoardPanel({ fromKey, days, status, version, now, draft }) {
  const { token } = useSession();
  const fleets = useAsync((signal) => listAll(listFleets, { token, signal }), []);
  const range = { from: new Date(dayStart(addDays(fromKey, -LOOKBACK_DAYS))).toISOString(), to: new Date(dayStart(addDays(fromKey, days))).toISOString() };
  const trips = useAsync((signal) => listAll(listSchedules, { token, signal, ...range, status }), [range.from, range.to, status, version]);
  const error = fleets.error || trips.error;
  if (error) {
    return <section className="card"><StateMessage icon="alert" title="Papan tidak dapat dimuat" action={<Button onClick={() => { fleets.reload(); trips.reload(); }}>Coba Lagi</Button>}>{describeError(error)}</StateMessage></section>;
  }
  if (!fleets.data || !trips.data) {
    return <Skeleton rows={1} height={360} label="Memuat papan armada" />;
  }
  if (!fleets.data.some((f) => f.status === 'ACTIVE') && trips.data.length === 0) {
    return <section className="card"><StateMessage icon="bus" title="Belum ada armada aktif" action={<Button to="/armada">Buka Armada</Button>}>Papan menampilkan perjalanan setiap armada aktif.</StateMessage></section>;
  }
  return (
    <section className="panel" aria-busy={trips.status === 'loading' || undefined}>
      <ScheduleBoard fleets={fleets.data} schedules={trips.data} fromKey={fromKey} days={days} now={now} draft={draft} />
    </section>
  );
}

// A3 · Jadwal (PUB-17, 18, 20). Tampilan, rentang, saringan, dan form tersimpan di alamat: ?tampil&dari&rentang&status&form.
export function SchedulesPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const notify = useToast();
  const now = useNow();
  const roomy = useMediaQuery('(min-width: 1400px)');
  const wide = useIsWide();
  const createRef = useRef(null);
  const [version, setVersion] = useState(0); // naik setelah menyimpan supaya papan atau daftar dimuat ulang
  const [draft, setDraft] = useState(null);

  const today = wibDateKey(new Date(now));
  const board = (params.get('tampil') || (wide ? 'papan' : 'daftar')) === 'papan';
  const fromKey = isDateKey(params.get('dari')) ? params.get('dari') : today;
  const span = params.get('rentang') === '7' ? '7' : '3';
  const status = params.get('status') in SCHEDULE_STATUS ? params.get('status') : '';
  const form = params.get('form');
  const editId = form && form !== 'baru' ? form : null;
  const days = form && !roomy ? 2 : Number(span); // form di samping mempersempit papan

  const update = useCallback((changes, options) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [key, value] of Object.entries({ hal: '', ...changes })) {
      if (value) { next.set(key, value); } else { next.delete(key); }
    }
    return next;
  }, options), [setParams]);

  // Papan mengikuti tanggal berangkat yang diisi, tetapi tidak menarik kembali admin yang menggesernya sendiri.
  const departureKey = form && draft ? wibDateKey(new Date(draft.departure_at)) : null;
  const viewRef = useRef();
  viewRef.current = { fromKey, days, update };
  useEffect(() => {
    const view = viewRef.current;
    if (departureKey && (departureKey < view.fromKey || departureKey >= addDays(view.fromKey, view.days))) {
      view.update({ dari: departureKey }, { replace: true });
    }
  }, [departureKey]);

  // Setelah form tertutup dan tombolnya kembali ada, fokus dikembalikan ke tombol itu.
  const hadForm = useRef(form);
  useEffect(() => {
    if (hadForm.current && !form) {
      createRef.current?.querySelector('button')?.focus();
    }
    hadForm.current = form;
  }, [form]);

  function closeForm() {
    setDraft(null);
    if (editId) {
      navigate(`/jadwal/${editId}`);
      return;
    }
    update({ form: '' }, { replace: true });
  }
  function saved() {
    notify('Draf jadwal disimpan');
    setVersion((n) => n + 1);
    closeForm();
  }

  return (
    <>
      <div className="head">
        <h1 className="title page-title"><b>Jadwal</b></h1>
        <div ref={createRef}>{!form && <Button icon="plus" onClick={() => update({ form: 'baru' })}>Buat Jadwal</Button>}</div>
      </div>
      <div className="toolbar">
        <OptionBar label="Tampilan" items={[
          { key: 'papan', label: 'Papan', active: board, onSelect: () => update({ tampil: 'papan', status: status === 'CANCELLED' ? '' : status }) },
          { key: 'daftar', label: 'Daftar', active: !board, onSelect: () => update({ tampil: 'daftar' }) }
        ]} />
        {board
          ? (
            <div className="range">
              <IconButton icon="prev" label="Hari sebelumnya" onClick={() => update({ dari: addDays(fromKey, -1) }, { replace: true })} />
              <span aria-live="polite">{rangeLabel(fromKey, days)}</span>
              <IconButton icon="chev" label="Hari berikutnya" onClick={() => update({ dari: addDays(fromKey, 1) }, { replace: true })} />
              <Button variant="plain" size="sm" disabled={fromKey === today} onClick={() => update({ dari: '' }, { replace: true })}>Hari ini</Button>
            </div>
          )
          : <div className="pill pill-named"><DateField label="Mulai" value={fromKey} min={EARLIEST} today={today} onChange={(key) => update({ dari: key === today ? '' : key })} /></div>}
        <div className="end">
          {board && !(form && !roomy) && <div className="pill"><Select label="Rentang" value={span} options={SPANS} align="end" onChange={(value) => update({ rentang: value === '3' ? '' : value })} /></div>}
          <div className="pill"><Select label="Status jadwal" value={board && status === 'CANCELLED' ? '' : status} options={statusOptions(!board)} align="end" onChange={(value) => update({ status: value })} /></div>
        </div>
      </div>
      <div className={`board-wrap${form ? ' with-form even' : ''}`}>
        {board
          ? <BoardPanel fromKey={fromKey} days={days} status={status === 'CANCELLED' ? '' : status} version={version} now={now} draft={form ? draft : null} />
          : <ScheduleList fromKey={fromKey} status={status} version={version} />}
        {form && <ScheduleForm key={form} id={editId} startKey={fromKey > today ? fromKey : addDays(today, 1)} now={now} onDraft={setDraft} onSaved={saved} onClose={closeForm} />}
      </div>
    </>
  );
}
