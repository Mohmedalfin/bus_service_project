import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { describeError, fieldErrors } from '../api/errors.js';
import { Icon } from '../components/Icon.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Dialog } from '../components/ui/Dialog.jsx';
import { TextField } from '../components/ui/TextField.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { focusFirstError } from '../lib/focusFirstError.js';
import { initials } from '../lib/format.js';
import { nameError, onlyErrors, phoneError } from '../lib/validators.js';
import { useNotifications } from '../notifications/NotificationProvider.jsx';
import { LogoutDialog } from '../session/LogoutDialog.jsx';
import { useSession } from '../session/SessionProvider.jsx';

function EditForm({ user, onDone }) {
  const { updateProfile } = useSession();
  const notify = useToast();
  const formRef = useRef(null);
  const [name, setName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const found = onlyErrors({ full_name: nameError(name), phone: phone.trim() ? phoneError(phone) : null });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(formRef.current);
      return;
    }
    const patch = {};
    if (name.trim() !== user.full_name) { patch.full_name = name.trim(); }
    if ((phone.trim() || null) !== (user.phone || null)) { patch.phone = phone.trim() || null; }
    if (Object.keys(patch).length === 0) {
      onDone();
      return;
    }
    setSaving(true);
    try {
      await updateProfile(patch);
      notify('Data diri tersimpan.');
      onDone();
    } catch (error) {
      const server = fieldErrors(error);
      setErrors(server);
      setFormError(Object.keys(server).length > 0 ? null : describeError(error));
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={submit} ref={formRef} noValidate>
      <TextField id="profile-name" label="Nama lengkap" icon="user" name="full_name" autoComplete="name" maxLength={120} value={name} error={errors.full_name} data-autofocus onChange={(e) => { setName(e.target.value); setErrors((p) => ({ ...p, full_name: undefined })); }} />
      <TextField id="profile-phone" label="Telepon (opsional)" icon="phone" type="tel" name="phone" inputMode="tel" autoComplete="tel" maxLength={32} value={phone} error={errors.phone} onChange={(e) => { setPhone(e.target.value); setErrors((p) => ({ ...p, phone: undefined })); }} />
      {formError && <Alert tone="bad" role="alert">{formError}</Alert>}
      <div className="dialog-actions">
        <Button variant="secondary" onClick={onDone} disabled={saving}>Batal</Button>
        <Button type="submit" loading={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</Button>
      </div>
    </form>
  );
}

// Tab "Profil": data akun dari PUB-03, perubahan nama/telepon lewat PUB-04. Email dan kata sandi tidak dapat diubah (PRD-05 §5).
export function ProfilePage() {
  const { user } = useSession();
  const { unread } = useNotifications();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="page page-narrow">
      <div className="profile-head">
        <span className="avatar avatar-lg" aria-hidden="true">{initials(user.full_name)}</span>
        <div><h1 className="heading">{user.full_name}</h1><p className="muted">{user.email}</p></div>
      </div>

      <section className="card">
        <div className="title-row"><h2 className="heading">Data diri</h2><Button variant="plain" size="sm" icon="edit" onClick={() => setEditing(true)}>Ubah</Button></div>
        <dl className="details">
          <div><dt>Nama lengkap</dt><dd>{user.full_name}</dd></div>
          <div><dt>Telepon</dt><dd>{user.phone || <span className="muted">Belum diisi</span>}</dd></div>
          <div><dt>Email</dt><dd>{user.email}<span className="muted small">Dipakai untuk masuk dan tidak dapat diubah.</span></dd></div>
        </dl>
      </section>

      <nav className="card menu-card" aria-label="Menu akun">
        <Link className="menu-item" to="/notifikasi"><Icon name="bell" /><span>Notifikasi</span>{unread > 0 && <span className="menu-count">{unread} baru</span>}<Icon name="chev" className="sm" /></Link>
        <Link className="menu-item" to="/tiket"><Icon name="ticket" /><span>Tiket perjalanan</span><Icon name="chev" className="sm" /></Link>
        <Link className="menu-item" to="/pesanan"><Icon name="hist" /><span>Riwayat pesanan</span><Icon name="chev" className="sm" /></Link>
        <button type="button" className="menu-item danger" onClick={() => setLeaving(true)}><Icon name="logout" /><span>Keluar</span></button>
      </nav>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Ubah data diri">{editing && <EditForm user={user} onDone={() => setEditing(false)} />}</Dialog>
      <LogoutDialog open={leaving} onClose={() => setLeaving(false)} />
    </div>
  );
}
