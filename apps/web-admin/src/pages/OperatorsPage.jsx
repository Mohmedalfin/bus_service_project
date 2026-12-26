import { useRef } from 'react';
import { Badge, Button, emailError, formatDateTime, nameError, newUuid, phoneError, StateMessage, TextField, useToast } from '@travel-booking/ui';
import { createOperator, listOperators, setOperatorStatus } from '../api/masters.js';
import { FormDialog } from '../components/FormDialog.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { PageHead } from '../components/PageHead.jsx';
import { StatusDialog } from '../components/StatusDialog.jsx';
import { useDialog } from '../hooks/useDialog.js';
import { useForm } from '../hooks/useForm.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { newPasswordError } from '../lib/checks.js';
import { useSession } from '../session/SessionProvider.jsx';

const CHECKS = {
  full_name: (value) => nameError(value, 'Nama lengkap'),
  email: emailError,
  phone: (value) => (value.trim() ? phoneError(value) : null),
  password: newPasswordError
};

function OperatorDialog({ open, onClose, onSaved }) {
  const { token } = useSession();
  // Isian yang sama memakai kunci yang sama saat dicoba lagi, sehingga akun tidak dibuat dua kali (AD-11).
  const attempt = useRef({ payload: '', key: '' });
  const form = useForm({
    initial: { full_name: '', email: '', phone: '', password: '' },
    checks: CHECKS,
    codeFields: { EMAIL_UNAVAILABLE: 'email' },
    onSubmit: async ({ full_name, email, phone, password }) => {
      const body = { full_name: full_name.trim(), email: email.trim().toLowerCase(), password, ...(phone.trim() && { phone: phone.trim() }) };
      const payload = JSON.stringify(body);
      if (attempt.current.payload !== payload) {
        attempt.current = { payload, key: newUuid() };
      }
      await createOperator(body, { token, idempotencyKey: attempt.current.key });
      onClose();
      onSaved('Petugas ditambahkan');
    }
  });
  return (
    <FormDialog open={open} onClose={onClose} title="Tambah petugas" form={form}>
      <TextField id="op-name" label="Nama lengkap" maxLength={120} autoComplete="off" {...form.bind('full_name')} />
      <TextField id="op-email" label="Email" type="email" inputMode="email" maxLength={254} autoComplete="off" {...form.bind('email')} />
      <TextField id="op-phone" label="Telepon (opsional)" type="tel" maxLength={32} autoComplete="off" {...form.bind('phone')} />
      <TextField id="op-password" label="Kata sandi awal" type="password" maxLength={128} autoComplete="new-password" hint="12–128 karakter. Sampaikan langsung kepada petugas." {...form.bind('password')} />
      <p className="muted small">Nama, email, dan kata sandi tidak dapat diubah admin setelah disimpan.</p>
    </FormDialog>
  );
}

// A8 · Petugas (PUB-05, 06, 07).
export function OperatorsPage() {
  const { token } = useSession();
  const list = usePagedList(listOperators);
  const form = useDialog();
  const toggle = useDialog();
  const notify = useToast();
  const target = toggle.item;
  const active = target?.status === 'ACTIVE';

  async function changeStatus() {
    await setOperatorStatus(target.id, active ? 'DISABLED' : 'ACTIVE', token);
    notify(active ? 'Petugas dinonaktifkan' : 'Petugas diaktifkan');
    list.reload();
  }

  return (
    <>
      <PageHead title="Petugas" action="Tambah Petugas" onAction={() => form.show()} />
      <PagedList list={list} label="Daftar petugas" empty={<StateMessage icon="users" title="Belum ada petugas">Petugas memindai tiket saat keberangkatan.</StateMessage>}>
        {(items) => (
          <table className="rows">
            <thead><tr><th>Nama</th><th>Telepon</th><th>Terdaftar</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>
              {items.map((o) => {
                const on = o.status === 'ACTIVE';
                return (
                  <tr key={o.id} className={on ? undefined : 'off'}>
                    <td><b>{o.full_name}</b><small>{o.email}</small></td>
                    <td className="hide-s">{o.phone || <span className="muted">Tidak diisi</span>}</td>
                    <td className="hide-s">{formatDateTime(o.created_at).split(',')[0]}</td>
                    <td className="st-cell"><Badge tone={on ? 'ok' : 'off'}>{on ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="act"><Button variant="plain" size="sm" className={on ? 'btn-danger-text' : ''} onClick={() => toggle.show(o)}>{on ? 'Nonaktifkan' : 'Aktifkan'}<span className="sr-only"> {o.full_name}</span></Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </PagedList>
      <OperatorDialog key={`form-${form.key}`} open={form.open} onClose={form.close} onSaved={(message) => { notify(message); list.reload(); }} />
      <StatusDialog key={`status-${toggle.key}`} open={toggle.open} onClose={toggle.close} name={target?.full_name} active={active} run={changeStatus}>
        {active ? 'Petugas tidak dapat masuk atau memindai tiket. Penugasannya pada jadwal tidak dihapus.' : 'Petugas dapat masuk dan memindai tiket pada jadwal yang ditugaskan kepadanya.'}
      </StatusDialog>
    </>
  );
}
