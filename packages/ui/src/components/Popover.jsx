import { useEffect, useRef } from 'react';

/**
 * Panel yang menempel pada pemicunya. Induk harus `position: relative` dan membungkus pemicu + panel (`anchorRef`).
 * Menutup lewat Escape, klik di luar, atau fokus keluar.
 */
export function Popover({ open, onClose, anchorRef, className = '', children, ...rest }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const outside = (event) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target)) {
        closeRef.current();
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current({ restoreFocus: true });
      }
    };
    const anchor = anchorRef.current;
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    anchor?.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      anchor?.removeEventListener('keydown', onKey);
    };
  }, [open, anchorRef]);

  // Menekan mouse di dalam panel tidak boleh memindah fokus: tanpa ini fokus jatuh ke <main tabindex="-1">, dianggap
  // "fokus keluar", dan panel menutup sebelum klik diterima.
  return open ? <div className={`popover ${className}`.trim()} data-lenis-prevent onMouseDown={(e) => e.preventDefault()} {...rest}>{children}</div> : null;
}
