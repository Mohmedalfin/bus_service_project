import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Brand, BusHero, Button, emailError, safeReturnPath, TextField } from '@travel-booking/ui';
import { titleFor } from '../config/screens.js';
import { useForm } from '../hooks/useForm.js';
import { useSession } from '../session/SessionProvider.jsx';

const CHECKS = { email: emailError, password: (value) => (value ? null : 'Kata sandi wajib diisi.') };

// A1 · Masuk (PUB-02). Tidak ada pendaftaran: akun admin dibuat pengelola sistem.
export function LoginPage() {
  const { status, notice, login } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const target = safeReturnPath(location.state && location.state.from, '/');
  const { bind, pending, formError, formProps } = useForm({
    initial: { email: '', password: '' },
    checks: CHECKS,
    onSubmit: async ({ email, password }) => {
      await login({ email: email.trim().toLowerCase(), password });
      navigate(target, { replace: true });
    }
  });

  useEffect(() => { document.title = titleFor('/masuk'); }, []);

  if (status === 'authenticated') {
    return <Navigate to={target} replace />;
  }

  return (
    <main className="login">
      <div className="login-side">
        <BusHero />
        <p className="heading">Atur jadwal, armada, dan penjualan dari satu tempat.</p>
      </div>
      <div className="login-form">
        <Brand />
        <h1 className="title">Masuk sebagai <b>Admin</b></h1>
        {notice && !formError && <Alert tone="wait" role="status">{notice}</Alert>}
        <form className="form" {...formProps}>
          <TextField id="login-email" label="Email" icon="mail" type="email" autoComplete="username" inputMode="email" maxLength={254} manualFill {...bind('email')} />
          <TextField id="login-password" label="Kata sandi" icon="lock" type="password" autoComplete="current-password" maxLength={512} manualFill {...bind('password')} />
          {formError && <Alert tone="bad" role="alert">{formError}</Alert>}
          <Button type="submit" block loading={pending}>{pending ? 'Memproses…' : 'Masuk'}</Button>
        </form>
        <p className="muted small">Akun admin dibuat oleh pengelola sistem.</p>
      </div>
    </main>
  );
}
