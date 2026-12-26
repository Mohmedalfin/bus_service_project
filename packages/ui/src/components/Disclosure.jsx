import { useEffect, useRef, useState } from 'react';
import { Popover } from './Popover.jsx';

// Tombol + panel yang menempel; menutup sendiri saat berpindah halaman.
export function Disclosure({ pathname, button, buttonClass, label, panelClass, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  useEffect(() => setOpen(false), [pathname]);
  const close = (o) => {
    setOpen(false);
    if (o?.restoreFocus) {
      buttonRef.current?.focus();
    }
  };
  return (
    <div className="disclosure" ref={rootRef}>
      <button ref={buttonRef} type="button" className={buttonClass} aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>{button(open)}</button>
      <Popover open={open} onClose={close} anchorRef={rootRef} className={panelClass}>{children(close)}</Popover>
    </div>
  );
}
