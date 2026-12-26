import { ActionDialog } from './ActionDialog.jsx';

// Konfirmasi mengaktifkan atau menonaktifkan data dasar.
export function StatusDialog({ name, active, ...dialog }) {
  const verb = active ? 'Nonaktifkan' : 'Aktifkan';
  return <ActionDialog title={`${verb} ${name}?`} confirmLabel={verb} tone={active ? 'danger' : 'primary'} {...dialog} />;
}
