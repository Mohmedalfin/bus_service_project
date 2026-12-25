import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon.jsx';

export function Topbar({ title, subtitle, backTo, action }) {
  const navigate = useNavigate();
  return (
    <div className="topbar">
      <button type="button" className="icon-btn" aria-label="Kembali" onClick={() => navigate(backTo)}><Icon name="back" /></button>
      <h1 className="t">{title}{subtitle && <small>{subtitle}</small>}</h1>
      {action || <span className="sp" />}
    </div>
  );
}
