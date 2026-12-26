import { useCallback, useRef, useState } from 'react';
import { newUuid } from '@travel-booking/ui';
import { readPhoto } from '../lib/readQr.js';
import { checkIn, validateTicket } from '../api/tickets.js';

const TICKET_CODE = /^[A-Za-z0-9_-]{43}$/; // PRD-05 §9
const REASONS = { TICKET_ALREADY_USED: 'used', CHECKIN_CLOSED: 'closed' };
const NOT_ASSIGNED = new Set(['FORBIDDEN', 'NOT_FOUND']);
// Tanpa jawaban yang pasti: penumpang mungkin sudah tercatat.
const uncertain = (error) => !error.status || error.status >= 500;

/**
 * Pemeriksaan dan konfirmasi satu tiket. result: null | { kind, code, ticket?, key?, error? } dengan kind
 * reading (foto) | unloaded | checking | ok | used | closed | invalid | foreign | unreadable | revoked | failed (belum terperiksa) | lost (belum pasti tercatat).
 * Isi QR hanya ada di state ini selama hasilnya tampil.
 */
export function useScan({ scheduleId, token, onBoarded, onUsed }) {
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const onUsedRef = useRef(onUsed);
  onUsedRef.current = onUsed;
  const turn = useRef(0); // jawaban untuk tiket yang sudah ditinggalkan tidak menimpa yang baru

  const clear = useCallback(() => { turn.current += 1; setResult(null); }, []);

  const check = useCallback(async (code) => {
    turn.current += 1;
    const mine = turn.current;
    if (!TICKET_CODE.test(code || '')) {
      setResult({ kind: code ? 'foreign' : 'unreadable' });
      return;
    }
    setResult({ kind: 'checking', code });
    let next;
    try {
      const { data } = await validateTicket(scheduleId, code, token);
      next = { kind: data.valid === true ? 'ok' : REASONS[data.reason_code] || 'invalid', code, ticket: data.ticket };
    } catch (error) {
      next = NOT_ASSIGNED.has(error.code) ? { kind: 'revoked' } : { kind: 'failed', code, error };
    }
    if (mine === turn.current) {
      setResult(next);
      if (next.kind === 'used') {
        onUsedRef.current(); // mungkin dicatat petugas lain: jumlah yang tampil ikut diperbarui
      }
    }
  }, [scheduleId, token]);

  const checkPhoto = useCallback(async (file) => {
    turn.current += 1;
    const mine = turn.current;
    setResult({ kind: 'reading' });
    let code;
    try {
      code = await readPhoto(file);
    } catch {
      if (mine === turn.current) {
        setResult({ kind: 'unloaded' });
      }
      return;
    }
    if (mine === turn.current) {
      await check(code);
    }
  }, [check]);

  async function confirm() {
    if (saving) {
      return;
    }
    const { code, ticket } = result;
    const key = result.key || newUuid();
    const mine = turn.current;
    setSaving(true);
    try {
      await checkIn(scheduleId, code, { token, key });
      clear();
      onBoarded(ticket);
    } catch (error) {
      if (mine !== turn.current) {
        return;
      }
      if (uncertain(error)) {
        setResult({ kind: 'lost', code, ticket, key });
      } else if (error.code === 'RATE_LIMITED') { // ditolak sebelum diproses
        setResult({ ...result, key, error });
      } else {
        await check(code); // didahului petugas lain, jam check-in habis, atau penugasan dicabut: keadaan terbaru dari server
      }
    } finally {
      setSaving(false);
    }
  }

  return { result, saving, check, checkPhoto, confirm, clear };
}
