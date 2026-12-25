import { Link } from 'react-router-dom';
import { Icon } from '../Icon.jsx';

/**
 * Pilihan sejajar. variant "segmented" = satu bidang dengan pilihan aktif terangkat; "chips" = pil yang dapat digulir.
 * Item dengan `to` dirender sebagai tautan (nav), selain itu tombol toggle (group).
 */
export function OptionBar({ items, variant = 'segmented', label, className = '' }) {
  const links = items.every((i) => i.to);
  const Root = links ? 'nav' : 'div';
  return (
    <Root className={`options options-${variant} ${className}`.trim()} role={links ? undefined : 'group'} aria-label={label}>
      {items.map(({ key, label: text, icon, active, to, onSelect, current = 'true', ...rest }) => {
        const content = <>{icon && <Icon name={icon} className="sm" />}<span>{text}</span></>;
        return links
          ? <Link key={key} to={to} className={active ? 'on' : ''} aria-current={active ? current : undefined} {...rest}>{content}</Link>
          : <button key={key} type="button" className={active ? 'on' : ''} aria-pressed={active} onClick={onSelect} {...rest}>{content}</button>;
      })}
    </Root>
  );
}
