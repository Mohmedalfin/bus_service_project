import { useEffect, useRef, useState } from 'react';
import { useIsWide } from '../hooks/useMediaQuery.js';
import { addMonths, monthLabel, monthOf, monthWeeks, shiftMonth, WEEKDAYS } from '../lib/calendar.js';
import { addDays, formatDateLong } from '../lib/format.js';
import { Icon } from './Icon.jsx';
import { IconButton } from './Button.jsx';
import { Dialog } from './Dialog.jsx';
import { Popover } from './Popover.jsx';

// Kalender satu bulan (pola grid WAI-ARIA): panah = hari/minggu, Home/End = awal/akhir minggu, PageUp/PageDown = bulan.
function Calendar({ value, min, today, onSelect }) {
  const [focused, setFocused] = useState(value);
  const gridRef = useRef(null);
  const moveFocus = useRef(true); // fokus ke tanggal saat dibuka dan saat digerakkan keyboard, bukan saat menekan tombol bulan
  const month = monthOf(focused);

  useEffect(() => {
    if (moveFocus.current) {
      gridRef.current?.querySelector(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
    }
  }, [focused]);

  const go = (key, byKeyboard) => { moveFocus.current = byKeyboard; setFocused(key < min ? min : key); };

  function onKeyDown(event) {
    const weekday = (new Date(`${focused}T12:00:00Z`).getUTCDay() + 6) % 7;
    const next = {
      ArrowLeft: () => addDays(focused, -1), ArrowRight: () => addDays(focused, 1), ArrowUp: () => addDays(focused, -7), ArrowDown: () => addDays(focused, 7),
      Home: () => addDays(focused, -weekday), End: () => addDays(focused, 6 - weekday), PageUp: () => shiftMonth(focused, -1), PageDown: () => shiftMonth(focused, 1)
    }[event.key];
    if (next) {
      event.preventDefault();
      go(next(), true);
    }
  }

  return (
    <div className="calendar">
      <div className="calendar-head">
        <IconButton icon="prev" label="Bulan sebelumnya" disabled={month <= monthOf(min)} onClick={() => go(shiftMonth(focused, -1), false)} />
        <b aria-live="polite">{monthLabel(month)}</b>
        <IconButton icon="chev" label="Bulan berikutnya" onClick={() => go(`${addMonths(month, 1)}-01`, false)} />
      </div>
      <table role="grid" aria-label={monthLabel(month)} ref={gridRef} onKeyDown={onKeyDown}>
        <thead><tr>{WEEKDAYS.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>
          {monthWeeks(month).map((week, w) => (
            <tr key={w}>
              {week.map((key, d) => (
                <td key={key || `x${d}`} aria-selected={key ? key === value : undefined}>
                  {key && (
                    <button type="button" data-date={key} tabIndex={key === focused ? 0 : -1} disabled={key < min} aria-label={formatDateLong(key)} aria-current={key === today ? 'date' : undefined} className={key === value ? 'on' : ''} onClick={() => onSelect(key)}>
                      {Number(key.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Pemilih tanggal pengganti <input type="date">: popover di layar lebar, lembar bawah di ponsel.
export function DateField({ label, value, min, today, onChange, icon = 'cal', invalid = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const wide = useIsWide();
  const select = (key) => {
    onChange(key);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const calendar = <Calendar value={value} min={min} today={today} onSelect={select} />;
  return (
    <div className={`select${invalid ? ' is-error' : ''}`} ref={rootRef}>
      <button ref={buttonRef} type="button" className="picker" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name={icon} />
        <span className="picker-text"><span className="picker-label">{label}</span>{' '}<span className="picker-value">{formatDateLong(value)}</span></span>
      </button>
      {wide
        ? <Popover open={open} onClose={(o) => { setOpen(false); if (o?.restoreFocus) { buttonRef.current?.focus(); } }} anchorRef={rootRef} className="popover-calendar" role="dialog" aria-label={label}>{calendar}</Popover>
        : <Dialog open={open} onClose={() => setOpen(false)} title={`Pilih tanggal ${label.toLowerCase()}`}>{open && calendar}</Dialog>}
    </div>
  );
}
