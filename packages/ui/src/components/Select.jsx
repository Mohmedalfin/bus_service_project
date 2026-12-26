import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import { Popover } from './Popover.jsx';

/**
 * Dropdown pilihan tunggal (pola "select-only combobox" WAI-ARIA) pengganti <select> bawaan browser.
 * Keyboard: panah, Home/End, Enter/Spasi, Escape, dan ketik untuk melompat ke pilihan.
 */
export function Select({ label, value, options, onChange, icon, className = '', name, align = 'start', invalid = false, describedBy }) {
  const id = useId();
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(selectedIndex);

  useEffect(() => {
    if (open) {
      listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [open, active]);

  const show = () => { setActive(selectedIndex); setOpen(true); };
  const choose = (index) => {
    onChange(options[index].value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  function onKeyDown(event) {
    const last = options.length - 1;
    const moves = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    if (event.key in moves) {
      event.preventDefault();
      if (open) { setActive(moves[event.key]); } else { show(); }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) { choose(active); } else { show(); }
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(event.key.toLowerCase()));
      if (hit >= 0) {
        if (!open) { setOpen(true); }
        setActive(hit);
      }
    }
  }

  return (
    <div className={`select${invalid ? ' is-error' : ''} ${className}`.trim()} ref={rootRef}>
      <button
        ref={buttonRef} type="button" role="combobox" className="picker" data-name={name}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-labelledby={`${id}-label ${id}-value`}
        aria-invalid={invalid || undefined} aria-describedby={describedBy}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}
      >
        {icon && <Icon name={icon} />}
        <span className="picker-text">
          <span className="picker-label" id={`${id}-label`}>{label}</span>
          <span className="picker-value" id={`${id}-value`}>{options[selectedIndex].label}</span>
        </span>
        <Icon name="down" className={`sm chevron${open ? ' up' : ''}`} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={rootRef} className={`popover-list align-${align}`}>
        <ul role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`} ref={listRef}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value} className={`option${i === active ? ' active' : ''}`} onPointerMove={() => setActive(i)} onClick={() => choose(i)}>
              <span>{o.label}</span>
              {o.value === value && <Icon name="check" className="sm" />}
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
