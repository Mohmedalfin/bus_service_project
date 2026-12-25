import { Icon } from '../Icon.jsx';

// Status singkat. Teks selalu ada; warna hanya penguat. tone: ok | wait | off | bad | info
export function Badge({ tone = 'off', children }) {
  return <span className={`badge tone-bg-${tone}`}>{children}</span>;
}

// Keadaan kosong atau gagal: apa yang terjadi, lalu langkah berikutnya.
export function StateMessage({ icon, title, children, action, headingLevel: Heading = 'h2', ...rest }) {
  return (
    <div className="state" {...rest}>
      {icon && <Icon name={icon} className="lg" />}
      <Heading className="heading">{title}</Heading>
      {children && <p className="muted">{children}</p>}
      {action && <div className="state-action">{action}</div>}
    </div>
  );
}

// Kerangka pemuatan yang meniru tinggi isi agar tidak menggeser tata letak. rows: jumlah kartu.
export function Skeleton({ rows = 1, height = 150, label, className = '' }) {
  return (
    <div className={`stack ${className}`.trim()} role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="card skeleton" key={i} style={{ minHeight: height }} aria-hidden="true"><i /><i /><i /></div>
      ))}
    </div>
  );
}
