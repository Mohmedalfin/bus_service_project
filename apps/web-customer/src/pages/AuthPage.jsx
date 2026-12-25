import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { describeError, fieldErrors } from '../api/errors.js';
import { Brand } from '../components/Brand.jsx';
import { BusHero } from '../components/BusHero.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { OptionBar } from '../components/ui/OptionBar.jsx';
import { TextField } from '../components/ui/TextField.jsx';
import { useIsWide } from '../hooks/useMediaQuery.js';
import { focusFirstError } from '../lib/focusFirstError.js';
import { newUuid } from '../lib/uuid.js';
import { safeReturnPath } from '../lib/returnPath.js';
import { emailError, nameError, onlyErrors, phoneError } from '../lib/validators.js';
import { useSession } from '../session/SessionProvider.jsx';

const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;
const passwordOk = (value) => { const n = Array.from(value).length; return n >= PASSWORD_MIN && n <= PASSWORD_MAX; };

// Satu aturan per field agar dapat diperiksa saat kirim maupun saat meninggalkan isian.
function checkField(mode, name, value) {
  switch (name) {
    case 'email': return emailError(value);
    case 'fullName': return nameError(value);
    case 'phone': return value.trim() ? phoneError(value) : null;
    default: return mode === 'login'
      ? (value.length > 0 ? null : 'Kata sandi wajib diisi.')
      : (passwordOk(value) ? null : `Kata sandi harus ${PASSWORD_MIN}–${PASSWORD_MAX} karakter.`);
  }
}

const FIELDS = { login: ['email', 'password'], register: ['fullName', 'email', 'phone', 'password'] };
const SERVER_FIELD = { full_name: 'fullName', email: 'email', password: 'password', phone: 'phone' };

// Layar 10 · Masuk / Daftar (PUB-01, PUB-02). Daftar selalu menjadi CUSTOMER.
export function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { status, notice, login, register } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const wide = useIsWide();
  const formRef = useRef(null);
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

  const setError = (name, message) => setErrors((prev) => ({ ...prev, [name]: message || undefined }));
  const bind = (name) => ({
    value: fields[name],
    error: errors[name],
    // Galat yang sedang tampil hilang begitu isian menjadi benar; galat baru muncul setelah isian ditinggalkan.
    onChange: (event) => {
      const { value } = event.target;
      setFields((prev) => ({ ...prev, [name]: value }));
      if (errors[name]) {
        setError(name, checkField(mode, name, value) && errors[name]);
      }
    },
    onBlur: () => { if (fields[name]) { setError(name, checkField(mode, name, fields[name])); } }
  });

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const found = onlyErrors(Object.fromEntries(FIELDS[mode].map((name) => [name, checkField(mode, name, fields[name])])));
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(formRef.current);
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
      const mapped = {};
      for (const [name, message] of Object.entries(fieldErrors(error))) {
        if (SERVER_FIELD[name]) {
          mapped[SERVER_FIELD[name]] = message;
        }
      }
      if (isRegister && error.code === 'EMAIL_UNAVAILABLE') {
        mapped.email = describeError(error);
      }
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

  const tab = (key, label, to) => ({ key, label, to, state: location.state, replace: true, active: mode === key, current: 'page' });
  return (
    <div className="auth">
      <div className="auth-side">
        {!wide && <Brand />}
        <BusHero className="auth-bus" />
        {wide && <p className="auth-tagline">Pilih kursi sendiri, bayar, dan terima e-ticket langsung di ponsel.</p>}
      </div>
      <div className="auth-form">
        <OptionBar label="Masuk atau daftar" items={[tab('login', 'Masuk', '/masuk'), tab('register', 'Daftar', '/daftar')]} />
        <h1 className="title">{isRegister ? 'Buat akun' : 'Selamat datang'} <b>{isRegister ? 'pelanggan baru' : 'kembali'}</b></h1>
        {notice && !formError && <Alert tone="wait" role="status">{notice}</Alert>}
        <form className="form" onSubmit={onSubmit} ref={formRef} noValidate>
          {isRegister && <TextField id="auth-name" label="Nama lengkap" icon="user" name="full_name" autoComplete="name" maxLength={120} {...bind('fullName')} />}
          <TextField id="auth-email" label="Email" icon="mail" type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} {...bind('email')} />
          {isRegister && <TextField id="auth-phone" label="Telepon (opsional)" icon="phone" type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={32} {...bind('phone')} />}
          <TextField
            id="auth-password" label="Kata sandi" icon="lock" type="password" name="password" autoComplete={isRegister ? 'new-password' : 'current-password'} maxLength={512}
            hint={isRegister ? `${PASSWORD_MIN}–${PASSWORD_MAX} karakter.` : undefined} hintTone={passwordOk(fields.password) ? 'ok' : undefined} {...bind('password')}
          />
          {formError && <Alert tone="bad" role="alert">{formError}</Alert>}
          <Button type="submit" block loading={pending}>{pending ? 'Memproses…' : (isRegister ? 'Daftar' : 'Masuk')}</Button>
        </form>
        <p className="muted small auth-foot">{isRegister ? 'Dengan mendaftar' : 'Dengan masuk'}, Anda menyetujui syarat dan ketentuan layanan.</p>
      </div>
    </div>
  );
}
