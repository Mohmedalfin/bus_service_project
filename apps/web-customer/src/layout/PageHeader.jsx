import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon.jsx';

// Kepala layar turunan: tombol kembali, judul, keterangan, dan satu aksi opsional. Menempel di atas pada ponsel.
export function PageHeader({ title, subtitle, backTo, action }) {
  return (
    <div className="page-header">
      <Link to={backTo} className="icon-btn" aria-label="Kembali"><Icon name="back" /></Link>
      <div className="page-header-text"><h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>
      {action || <span className="page-header-gap" />}
    </div>
  );
}
