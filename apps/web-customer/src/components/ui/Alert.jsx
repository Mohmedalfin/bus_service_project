import { Icon } from '../Icon.jsx';

const ICON = { info: 'info', ok: 'check', wait: 'clock', bad: 'alert' };

// Pesan di dalam alur halaman. Beri role="alert" untuk galat, role="status" untuk kabar.
export function Alert({ tone = 'info', icon, children, action, ...rest }) {
  return (
    <div className={`alert tone-bg-${tone}`} {...rest}>
      <Icon name={icon || ICON[tone]} />
      <div>{children}{action && <div className="alert-action">{action}</div>}</div>
    </div>
  );
}
