import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { describeError, fieldErrors } from '../api/errors.js';
import { Brand } from '../components/Brand.jsx';
import { BusHero } from '../components/BusHero.jsx';
import { Icon } from '../components/Icon.jsx';
import { newUuid } from '../lib/uuid.js';
import { safeReturnPath } from '../lib/returnPath.js';
import { useSession } from '../session/SessionProvider.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+0-9][0-9\s()-]{5,31}$/;

// Validasi bantu di klien; aturan sebenarnya tetap di server (auth.validator.js).
function validate(mode, f) {
  const e = {};
  if (!EMAIL_RE.test(f.email.trim()) || f.email.trim().length > 254) {
    e.email = 'Format email tidak valid.';
  }
  if (mode === 'login') {
    if (f.password.length === 0) {
      e.password = 'Kata sandi wajib diisi.';
    }
    return e;
  }
  const len = Array.from(f.password).length;
  if (len < 12 || len > 128) {
    e.password = 'Kata sandi harus 12–128 karakter.';
  }
  const name = f.fullName.trim();
  if (name.length === 0 || name.length > 120) {
    e.fullName = 'Nama wajib diisi (maksimal 120 karakter).';
  }
  if (f.phone.trim() && !PHONE_RE.test(f.phone.trim())) {
    e.phone = 'Nomor telepon tidak valid.';
  }
  return e;
}

const SERVER_FIELD = { full_name: 'fullName', email: 'email', password: 'password', phone: 'phone' };

// Layar 10 · Masuk / Daftar (PUB-01, PUB-02). Daftar selalu menjadi CUSTOMER.
export function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { status, notice, login, register } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [fields, setFields] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [pending, setPending] = useState(false);
  // Satu Idempotency-Key per "niat daftar": dipakai ulang saat retry isian yang sama, diganti bila isian berubah.
  const keyRef = useRef({ key: newUuid(), signature: '' });

  const target = safeReturnPath(location.state && location.state.from);

  if (status === 'authenticated') {
    return <Navigate to={target} replace />;
  }

  const set = (name) => (event) => {
    setFields((prev) => ({ ...prev, [name]: event.target.value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const found = validate(mode, fields);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      return;
    }
    const email = fields.email.trim().toLowerCase();
    setPending(true);
    try {
      if (isRegister) {
        const signature = JSON.stringify([fields.fullName.trim(), email, fields.phone.trim(), fields.password]);
        if (keyRef.current.signature !== signature) {
          keyRef.current = { key: newUuid(), signature };
        }
        await register({ fullName: fields.fullName.trim(), email, password: fields.password, phone: fields.phone.trim() || undefined }, keyRef.current.key);
      } else {
        await login({ email, password: fields.password });
      }
      navigate(target, { replace: true });
    } catch (error) {
      const server = fieldErrors(error);
      const mapped = {};
      for (const [name, message] of Object.entries(server)) {
        if (SERVER_FIELD[name]) {
          mapped[SERVER_FIELD[name]] = message;
        }
      }
      setErrors(mapped);
      setFormError(Object.keys(mapped).length > 0 ? null : describeError(error));
      if (isRegister && error.code === 'EMAIL_UNAVAILABLE') {
        setErrors({ email: describeError(error) });
        setFormError(null);
      }
    } finally {
      setPending(false);
    }
  }

  const hint = (name) => (errors[name] ? <p className="field-error" id={`${name}-error`}>{errors[name]}</p> : null);
  const bind = (name) => ({ 'aria-invalid': errors[name] ? 'true' : undefined, 'aria-describedby': errors[name] ? `${name}-error` : undefined });

  return (
    <div className="auth">
      <div className="blob" style={{ width: 260, height: 260, left: -60, top: 20 }} />
      <div className="auth-hero">
        <Brand size={19} />
        <BusHero className="auth-bus" />
      </div>
      <div className="auth-form">
        <nav className="seg" aria-label="Mode">
          <Link to="/masuk" state={location.state} className={isRegister ? '' : 'on'} aria-current={isRegister ? undefined : 'page'}>Masuk</Link>
          <Link to="/daftar" state={location.state} className={isRegister ? 'on' : ''} aria-current={isRegister ? 'page' : undefined}>Daftar</Link>
        </nav>
        <h1 className="h-title auth-title">
          {isRegister ? 'Buat akun' : 'Selamat datang'}<b>{isRegister ? 'pelanggan baru' : 'kembali'}</b>
        </h1>
        {notice && !formError && <p className="notice" role="status">{notice}</p>}
        <form onSubmit={onSubmit} noValidate>
          {isRegister && (
            <div className="field-block">
              <label className="field">
                <Icon name="user" />
                <span className="field-body">
                  <span className="label">Nama lengkap</span>
                  <input className="value" type="text" name="full_name" autoComplete="name" maxLength={120} value={fields.fullName} onChange={set('fullName')} {...bind('fullName')} />
                </span>
              </label>
              {hint('fullName')}
            </div>
          )}
          <div className="field-block">
            <label className="field">
              <Icon name="mail" />
              <span className="field-body">
                <span className="label">Email</span>
                <input className="value" type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} value={fields.email} onChange={set('email')} {...bind('email')} />
              </span>
            </label>
            {hint('email')}
          </div>
          {isRegister && (
            <div className="field-block">
              <label className="field">
                <Icon name="phone" />
                <span className="field-body">
                  <span className="label">Telepon (opsional)</span>
                  <input className="value" type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={32} value={fields.phone} onChange={set('phone')} {...bind('phone')} />
                </span>
              </label>
              {hint('phone')}
            </div>
          )}
          <div className="field-block">
            <label className="field">
              <Icon name="lock" />
              <span className="field-body">
                <span className="label">Kata sandi</span>
                <input className="value" type="password" name="password" autoComplete={isRegister ? 'new-password' : 'current-password'} maxLength={512} value={fields.password} onChange={set('password')} {...bind('password')} />
              </span>
            </label>
            {hint('password')}
            {isRegister && !errors.password && <p className="muted field-note">12–128 karakter.</p>}
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button type="submit" className="btn" disabled={pending}>
            {pending ? 'Memproses…' : (isRegister ? 'Daftar' : 'Masuk')}
          </button>
        </form>
        <p className="muted auth-foot">
          {isRegister ? 'Dengan mendaftar' : 'Dengan masuk'}, Anda menyetujui syarat dan ketentuan layanan.
        </p>
      </div>
    </div>
  );
}
