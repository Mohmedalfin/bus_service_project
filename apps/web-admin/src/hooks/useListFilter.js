import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { wibDateKey } from '@travel-booking/ui';
import { periodDates, readPeriod } from '../lib/period.js';
import { useNow } from './useNow.js';

// Saringan status dan tanggal sebuah daftar, disimpan di alamat. `statuses`: nilai status yang boleh dipilih.
export function useListFilter({ statuses, defaultPeriod }) {
  const [params, setParams] = useSearchParams();
  const today = wibDateKey(new Date(useNow()));
  const asked = params.get('status');
  const status = statuses.includes(asked) ? asked : '';
  const period = readPeriod(params.get('periode'), defaultPeriod);
  const set = useCallback((changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [key, value] of Object.entries({ hal: '', ...changes })) {
      if (value) { next.set(key, value); } else { next.delete(key); }
    }
    return next;
  }), [setParams]);
  return {
    status, period, today, dates: periodDates(period, today),
    setStatus: (value) => set({ status: value }),
    setPeriod: (value) => set({ periode: value === defaultPeriod ? '' : value }),
    showAll: () => set({ status: '', periode: 'semua' }),
    narrowed: Boolean(status) || period !== 'semua'
  };
}
