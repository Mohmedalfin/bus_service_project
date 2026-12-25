import { Link } from 'react-router-dom';
import { Icon } from '../Icon.jsx';

// Tombol tunggal aplikasi. `to` merender tautan dengan tampilan sama; `loading` menonaktifkan dan menampilkan pemutar.
// variant: primary | secondary | danger | plain. size: md | sm.
export function Button({ variant = 'primary', size = 'md', icon, iconEnd, loading = false, block = false, to, disabled = false, className = '', children, ...rest }) {
  const cls = ['btn', `btn-${variant}`, size === 'sm' && 'btn-sm', block && 'btn-block', className].filter(Boolean).join(' ');
  const content = (
    <>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon && <Icon name={icon} />}
      <span>{children}</span>
      {iconEnd && !loading && <Icon name={iconEnd} />}
    </>
  );
  if (to && !disabled) {
    return <Link to={to} className={cls} {...rest}>{content}</Link>;
  }
  return <button type="button" className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>{content}</button>;
}

// Tombol ikon tanpa kotak. `label` menjadi nama aksesibel sekaligus tooltip saat hover/fokus keyboard.
export function IconButton({ icon, label, size = '', tip = 'bottom', className = '', busy = false, ...rest }) {
  return (
    <button type="button" className={`icon-btn ${className}`.trim()} aria-label={label} data-tip={label} data-tip-pos={tip} aria-busy={busy || undefined} {...rest}>
      <Icon name={icon} className={size} />
    </button>
  );
}
