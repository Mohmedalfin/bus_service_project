import { useState } from 'react';
import { ConfirmDialog } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

// Konfirmasi mengaktifkan atau menonaktifkan. `run` mengirim perubahan; dialog baru menutup setelah server menerimanya.
export function StatusDialog({ open, onClose, name, active, run, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const verb = active ? 'Nonaktifkan' : 'Aktifkan';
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
    <ConfirmDialog open={open} onClose={onClose} onConfirm={confirm} title={`${verb} ${name}?`} confirmLabel={verb} busyLabel="Memproses…" tone={active ? 'danger' : 'primary'} busy={busy} error={error}>
      {children}
    </ConfirmDialog>
  );
}
