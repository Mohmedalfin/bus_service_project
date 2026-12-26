import { useAsync, useLiveRefresh } from '@travel-booking/ui';
import { loadManifest } from '../api/schedules.js';

// Penumpang satu jadwal, diperbarui sendiri karena beberapa petugas dapat bekerja bersamaan (PRD-11 OP-08).
export function useManifest(scheduleId, token) {
  const manifest = useAsync((signal) => loadManifest(scheduleId, { token, signal }), [scheduleId, token]);
  useLiveRefresh(manifest.refresh);
  const tally = manifest.data && { total: manifest.data.length, boarded: manifest.data.filter((p) => p.status === 'USED').length };
  return { ...manifest, tally };
}
