import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageScrollContext } from '../hooks/pageScroll.js';
import { useReducedMotion } from '../hooks/useMediaQuery.js';
import { Alert } from './Alert.jsx';
import { Button, IconButton } from './Button.jsx';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])';
const EXIT_MS = 160;

// Menahan elemen di DOM selama animasi keluar; langsung dilepas bila pengguna meminta gerak berkurang.
function usePresence(open, reduced) {
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (open) {
      setPresent(true);
      return undefined;
    }
    const t = setTimeout(() => setPresent(false), reduced ? 0 : EXIT_MS);
    return () => clearTimeout(t);
  }, [open, reduced]);
  return open || (present && !reduced);
}

/**
 * Dialog modal: fokus terkunci di dalam dan kembali ke pemicu saat ditutup, Escape/klik latar menutup,
 * gulir halaman dikunci. Di ponsel tampil sebagai lembar bawah (CSS). `role` alertdialog untuk konfirmasi.
 */
export function Dialog({ open, onClose, title, role = 'dialog', dismissible = true, closeButton = true, className = '', describedBy, children }) {
  const pageScroll = useContext(PageScrollContext);
  const reduced = useReducedMotion();
  const present = usePresence(open, reduced);
  const panelRef = useRef(null);
  const titleId = useId();
  // Pemicu dicatat saat render: efek milik isi dialog (mis. kalender) berjalan lebih dulu dan sudah memindah fokus.
  const openerRef = useRef(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    openerRef.current = document.activeElement;
  }
  wasOpen.current = open;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const opener = openerRef.current;
    const root = document.documentElement;
    root.classList.add('scroll-locked');
    pageScroll?.stop();
    const panel = panelRef.current;
    if (!panel.contains(document.activeElement)) {
      (panel.querySelector('[data-autofocus]') || panel).focus({ preventScroll: true });
    }
    return () => {
      root.classList.remove('scroll-locked');
      pageScroll?.start();
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, pageScroll]);

  if (!present) {
    return null;
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && dismissible) {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <div className="scrim" data-state={open ? 'open' : 'closed'} onPointerDown={(e) => { if (dismissible && e.target === e.currentTarget) { onClose(); } }}>
      <div ref={panelRef} className={`dialog ${className}`.trim()} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={describedBy} tabIndex={-1} onKeyDown={onKeyDown} data-lenis-prevent>
        <div className="dialog-head">
          <h2 className="heading" id={titleId}>{title}</h2>
          {closeButton && <IconButton icon="close" label="Tutup" onClick={onClose} disabled={!dismissible} />}
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// Konfirmasi tindakan. Fokus awal pada tombol batal agar Enter tidak langsung menjalankan tindakan.
export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel, busyLabel, cancelLabel = 'Batal', tone = 'danger', busy = false, error }) {
  const bodyId = useId();
  return (
    <Dialog open={open} onClose={onClose} title={title} role="alertdialog" dismissible={!busy} closeButton={false} className="dialog-confirm" describedBy={bodyId}>
      <p className="muted" id={bodyId}>{children}</p>
      {error && <Alert tone="bad" role="alert">{error}</Alert>}
      <div className="dialog-actions">
        <Button variant="secondary" onClick={onClose} disabled={busy} data-autofocus>{cancelLabel}</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>{busy && busyLabel ? busyLabel : confirmLabel}</Button>
      </div>
    </Dialog>
  );
}
