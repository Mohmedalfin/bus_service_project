import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Brand, Button, createUseForm, emailError, TextField } from '@travel-booking/ui';
import { describeError, fieldErrors } from '../api/errors.js';
import { useSession } from '../session/SessionProvider.jsx';

const useForm = createUseForm({ describeError, fieldErrors });
const CHECKS = { email: emailError, password: (value) => (value ? null : 'Kata sandi wajib diisi.') };

// O1 · Masuk (PUB-02). Tidak ada pendaftaran: akun petugas dibuat admin (PUB-05).
export function LoginPage() {
  const { status, notice, login } = useSession();
  const { bind, pending, formError, formProps } = useForm({
    initial: { email: '', password: '' },
    checks: CHECKS,
    onSubmit: ({ email, password }) => login({ email: email.trim().toLowerCase(), password })
  });

  useEffect(() => { document.title = 'Masuk · Petugas NusaTrans'; }, []);

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }
  return (
    <main className="login">
      <Brand />
      <h1 className="title">Masuk sebagai <b>Petugas</b></h1>
      {notice && !formError && <Alert tone="wait" role="status">{notice}</Alert>}
      <form className="form" {...formProps}>
        <TextField id="login-email" label="Email" icon="mail" type="email" autoComplete="username" inputMode="email" maxLength={254} manualFill {...bind('email')} />
        <TextField id="login-password" label="Kata sandi" icon="lock" type="password" autoComplete="current-password" maxLength={512} manualFill {...bind('password')} />
        {formError && <Alert tone="bad" role="alert">{formError}</Alert>}
        <Button type="submit" block loading={pending}>{pending ? 'Memproses…' : 'Masuk'}</Button>
      </form>
      <p className="muted">Akun petugas dibuat oleh admin.</p>
    </main>
  );
}
