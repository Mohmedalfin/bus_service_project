import { useState } from 'react';
import { Icon } from './Icon.jsx';

/**
 * Field teks dengan label mengambang. Label berpindah lewat CSS (:focus / :not(:placeholder-shown) / :autofill),
 * jadi tetap benar untuk nilai awal dan pengisian otomatis browser. `error` menggantikan `hint` di baris yang sama.
 * `manualFill`: terkunci sampai disentuh, karena browser mengisi kata sandi tersimpan saat halaman dibuka dan
 * mengabaikan autocomplete="off". Pengelola kata sandi tetap dapat dipilih setelah isian disentuh.
 */
export function TextField({ id, label, icon, error, hint, hintTone, type = 'text', className = '', manualFill = false, onFocus, ...input }) {
  const [locked, setLocked] = useState(manualFill);
  const unlock = () => setLocked(false);
  const [revealed, setRevealed] = useState(false);
  const secret = type === 'password';
  const message = error || hint;
  const messageId = `${id}-msg`;
  return (
    <div className={`tf${error ? ' is-error' : ''} ${className}`.trim()}>
      <div className="tf-box">
        {icon && <Icon name={icon} />}
        <div className="tf-control">
          <input id={id} type={secret && revealed ? 'text' : type} placeholder=" " aria-invalid={error ? 'true' : undefined} aria-describedby={message ? messageId : undefined} readOnly={locked} onPointerDown={unlock} onFocus={(event) => { unlock(); onFocus?.(event); }} {...input} />
          <label htmlFor={id}>{label}</label>
        </div>
        {secret && (
          <button type="button" className="icon-btn tf-reveal" aria-label={revealed ? 'Sembunyikan karakter' : 'Tampilkan karakter'} aria-pressed={revealed} onClick={() => setRevealed((v) => !v)}>
            <Icon name={revealed ? 'eyeOff' : 'eye'} />
          </button>
        )}
      </div>
      <div className={`tf-msg${message ? ' open' : ''}`}>
        <p id={messageId} className={error ? 'tone-bad' : hintTone === 'ok' ? 'tone-ok' : 'muted'}>
          {error && <Icon name="alert" className="sm" />}
          {!error && hintTone === 'ok' && <Icon name="check" className="sm" />}
          {message}
        </p>
      </div>
    </div>
  );
}
