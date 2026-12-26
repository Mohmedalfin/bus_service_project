import { useState } from 'react';
import { Alert, Button, IconButton, initials, Select, Skeleton, useAsync, useToast } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { listOperators } from '../api/masters.js';
import { listAll } from '../api/resource.js';
import { assignOperator, listAssignments, releaseOperator } from '../api/schedules.js';
import { useSession } from '../session/SessionProvider.jsx';
import { PanelFailure } from './PanelFailure.jsx';

// Petugas bertugas (PUB-23..25). API hanya memberi ID, jadi nama digabung dari daftar petugas (G-09).
export function CrewPanel({ schedule: s, editable }) {
  const { token } = useSession();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const { status, data, error, reload } = useAsync(async (signal) => {
    const [assigned, operators] = await Promise.all([listAll(listAssignments(s.schedule_id), { token, signal }), listAll(listOperators, { token, signal })]);
    return { ids: assigned.map((a) => a.operator_id), operators };
  }, [s.schedule_id]);

  async function run(request, operatorId, message) {
    setBusy(true);
    setProblem(null);
    try {
      await request(s.schedule_id, operatorId, token);
      notify(message);
      reload();
    } catch (cause) {
      setProblem(describeError(cause));
    } finally {
      setBusy(false);
    }
  }

  const crew = data?.ids.map((id) => data.operators.find((o) => o.id === id) || { id, full_name: 'Petugas tidak dikenal' });
  const free = data?.operators.filter((o) => o.status === 'ACTIVE' && !data.ids.includes(o.id));
  return (
    <section className="panel" aria-labelledby="crew-title">
      <div className="panel-head"><h2 className="heading" id="crew-title">Petugas bertugas</h2></div>
      {status === 'error' && <PanelFailure title="Petugas tidak dapat dimuat" error={error} reload={reload} />}
      {status !== 'error' && !data && <div className="pad"><Skeleton rows={1} height={90} label="Memuat petugas" /></div>}
      {status !== 'error' && data && (
        <div className="pad" aria-busy={busy || undefined}>
          {crew.length === 0 && <p className="muted">Belum ada petugas. Tanpa petugas, tiket tidak dapat dipindai saat naik.</p>}
          <ul className="people">
            {crew.map((o) => (
              <li key={o.id}>
                <span className="avatar" aria-hidden="true">{initials(o.full_name)}</span>
                <div><b>{o.full_name}</b>{o.status === 'DISABLED' && <small>Akun nonaktif, tidak dapat memindai tiket</small>}</div>
                {editable && <IconButton icon="close" label={`Lepas ${o.full_name}`} disabled={busy} onClick={() => run(releaseOperator, o.id, 'Petugas dilepas dari jadwal')} />}
              </li>
            ))}
          </ul>
          {editable && free.length > 0 && <div className="field"><Select label="Tambah petugas" value="" options={[{ value: '', label: 'Pilih petugas' }, ...free.map((o) => ({ value: o.id, label: o.full_name }))]} onChange={(id) => { if (id && !busy) { run(assignOperator, id, 'Petugas ditugaskan'); } }} /></div>}
          {editable && free.length === 0 && crew.length === 0 && <Button variant="secondary" size="sm" to="/petugas">Buka Petugas</Button>}
          {problem && <Alert tone="bad" role="alert">{problem}</Alert>}
        </div>
      )}
    </section>
  );
}
