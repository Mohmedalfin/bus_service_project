import { useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon.jsx';
import { Popover } from './Popover.jsx';

/**
 * Isian kota dengan saran (combobox yang dapat diketik) pengganti <datalist>. Saran hanya mempercepat pengetikan:
 * kota lain tetap diterima karena pencocokan sebenarnya dilakukan server.
 */
export function CityField({ label, name, value, onChange, cities, icon, iconClass = '', placeholder, invalid = false }) {
  const id = useId();
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [filtering, setFiltering] = useState(false); // saat baru difokus, tampilkan semua kota walau field sudah terisi

  const options = useMemo(() => {
    const q = value.trim().toLowerCase();
    return filtering && q ? cities.filter((c) => c.toLowerCase().includes(q)) : cities;
  }, [cities, value, filtering]);

  const show = () => { setFiltering(false); setActive(-1); setOpen(true); };
  const choose = (city) => { onChange(city); setOpen(false); setActive(-1); };
  const expanded = open && options.length > 0;

  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) { show(); return; }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + options.length) % options.length);
    } else if (event.key === 'Enter' && expanded && active >= 0) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className={`select city${invalid ? ' is-error' : ''}`} ref={rootRef}>
      <label className="picker" htmlFor={id}>
        <Icon name={icon} className={iconClass} />
        <span className="picker-text">
          <span className="picker-label">{label}</span>
          <input
            id={id} name={name} className="picker-value" type="text" role="combobox" autoComplete="off" maxLength={100} placeholder={placeholder}
            aria-label={label} aria-autocomplete="list" aria-expanded={expanded} aria-controls={`${id}-list`} aria-invalid={invalid || undefined}
            aria-activedescendant={expanded && active >= 0 ? `${id}-${active}` : undefined}
            value={value} onFocus={show} onClick={() => !open && show()} onKeyDown={onKeyDown}
            onChange={(e) => { onChange(e.target.value); setFiltering(true); setActive(-1); setOpen(true); }}
          />
        </span>
      </label>
      <Popover open={expanded} onClose={() => setOpen(false)} anchorRef={rootRef} className="popover-list">
        <ul role="listbox" id={`${id}-list`} aria-label={`Saran kota ${label.toLowerCase()}`}>
          {options.map((city, i) => (
            // pointerdown dicegah agar fokus tetap di isian saat memilih.
            <li key={city} id={`${id}-${i}`} role="option" aria-selected={i === active} className={`option${i === active ? ' active' : ''}`} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setActive(i)} onClick={() => choose(city)}>
              <span>{city}</span>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
