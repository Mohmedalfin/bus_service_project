import { useState } from 'react';
import { ConfirmDialog } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

// Konfirmasi sebuah tindakan. `run` mengirim perubahan; dialog baru menutup setelah server menerimanya.
export function ActionDialog({ open, onClose, run, title, confirmLabel, tone, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await run();
      onClose();
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ConfirmDialog open={open} onClose={onClose} onConfirm={confirm} title={title} confirmLabel={confirmLabel} busyLabel="Memproses…" tone={tone} busy={busy} error={error}>
      {children}
    </ConfirmDialog>
  );
}
