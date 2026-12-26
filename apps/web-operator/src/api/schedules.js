import { list, listAll } from '@travel-booking/ui';

const MANIFEST_PAGE = 50; // jawaban antarlayanan dibatasi 512 kunci JSON (PRD-11 GO-04)

// Jadwal yang ditugaskan kepada petugas yang masuk (PUB-48).
export const listOwnSchedules = list('/operator/schedules');

// Seluruh penumpang bertiket pada satu jadwal (PUB-47), urut kursi: 2A sebelum 10A.
export async function loadManifest(scheduleId, { token, signal }) {
  const rows = await listAll(list(`/operator/schedules/${encodeURIComponent(scheduleId)}/manifest`), { token, signal, limit: MANIFEST_PAGE });
  return rows.sort((a, b) => a.seat_label.localeCompare(b.seat_label, 'id', { numeric: true }));
}
