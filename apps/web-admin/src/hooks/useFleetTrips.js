import { addDays, useAsync, wibDateKey } from '@travel-booking/ui';
import { listAll } from '../api/resource.js';
import { listSchedules } from '../api/schedules.js';
import { dayStart } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';

const LOOKBACK_DAYS = 30; // cukup untuk bentrok dan kota terakhir; armada yang lebih lama menganggur tidak diberi saran lokasi

/** Jadwal satu armada di sekitar perjalanan ini, untuk pemeriksaan bentrok dan lokasi (AD-01, AD-02). */
export function useFleetTrips(fleetId, departureAt, arrivalAt) {
  const { token } = useSession();
  const from = new Date(dayStart(addDays(wibDateKey(new Date(departureAt)), -LOOKBACK_DAYS))).toISOString();
  const to = new Date(dayStart(addDays(wibDateKey(new Date(arrivalAt)), 1))).toISOString();
  const { status, data, reload } = useAsync(
    async (signal) => ({ fleetId, trips: fleetId ? await listAll(listSchedules, { token, signal, fleet_id: fleetId, from, to }) : [] }),
    [fleetId, from, to]
  );
  // Hasil armada sebelumnya tidak boleh dipakai menilai armada yang baru dipilih.
  const current = data?.fleetId === fleetId;
  return { trips: current ? data.trips : [], ready: status === 'success' && current, failed: status === 'error', reload };
}
