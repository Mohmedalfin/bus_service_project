import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Brand, BusHero, Button, emailError, focusFirstError, onlyErrors, safeReturnPath, TextField } from '@travel-booking/ui';
import { describeError, fieldErrors } from '../api/errors.js';
import { titleFor } from '../config/screens.js';
import { useSession } from '../session/SessionProvider.jsx';

const CHECKS = { email: emailError, password: (value) => (value ? null : 'Kata sandi wajib diisi.') };

// A1 · Masuk (PUB-02). Tidak ada pendaftaran: akun admin dibuat pengelola sistem.
export function LoginPage() {
  const { status, notice, login } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const formRef = useRef(null);
  const [fields, setFields] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [pending, setPending] = useState(false);
  const target = safeReturnPath(location.state && location.state.from, '/');

  useEffect(() => { document.title = titleFor('/masuk'); }, []);

  if (status === 'authenticated') {
    return <Navigate to={target} replace />;
  }

  const bind = (name) => ({
    name,
    value: fields[name],
    error: errors[name],
    onChange: (event) => {
      const { value } = event.target;
      setFields((prev) => ({ ...prev, [name]: value }));
      if (errors[name] && !CHECKS[name](value)) {
        setErrors((prev) => ({ ...prev, [name]: undefined }));
      }
    },
    onBlur: () => { if (fields[name]) { setErrors((prev) => ({ ...prev, [name]: CHECKS[name](fields[name]) || undefined })); } }
  });

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const found = onlyErrors({ email: CHECKS.email(fields.email), password: CHECKS.password(fields.password) });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(formRef.current);
      return;
    }
    setPending(true);
    try {
      await login({ email: fields.email.trim().toLowerCase(), password: fields.password });
      navigate(target, { replace: true });
    } catch (error) {
      const { email, password } = fieldErrors(error);
      const mapped = onlyErrors({ email, password });
      setErrors(mapped);
      if (Object.keys(mapped).length > 0) {
        focusFirstError(formRef.current);
      } else {
        setFormError(describeError(error));
      }
    } finally {
      setPending(false);
    }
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
        <form className="form" onSubmit={onSubmit} ref={formRef} noValidate>
          <TextField id="login-email" label="Email" icon="mail" type="email" autoComplete="username" inputMode="email" maxLength={254} {...bind('email')} />
          <TextField id="login-password" label="Kata sandi" icon="lock" type="password" autoComplete="current-password" maxLength={512} {...bind('password')} />
          {formError && <Alert tone="bad" role="alert">{formError}</Alert>}
          <Button type="submit" block loading={pending}>{pending ? 'Memproses…' : 'Masuk'}</Button>
        </form>
        <p className="muted small">Akun admin dibuat oleh pengelola sistem.</p>
      </div>
    </main>
  );
}
