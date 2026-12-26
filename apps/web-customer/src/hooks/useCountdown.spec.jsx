import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCountdown } from './useCountdown.js';

describe('useCountdown', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-30T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('menghitung mundur dari expires_at server dan memanggil onExpire tepat sekali', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useCountdown('2026-12-30T10:00:03Z', 0, onExpire));
    expect([result.current.minutes, result.current.seconds]).toEqual([0, 3]);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current.seconds).toBe(1);
    expect(onExpire).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(result.current.remainingMs).toBe(0);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('memakai jam server (offset) bukan jam perangkat', () => {
    // Perangkat terlambat 60 dtk dari server: sisa waktu nyata 15 menit - 60 dtk... server sudah 60 dtk lebih maju.
    const { result } = renderHook(() => useCountdown('2026-12-30T10:15:00Z', 60000, () => {}));
    expect([result.current.minutes, result.current.seconds]).toEqual([14, 0]);
  });

  it('tanpa expires_at tidak menghitung dan tidak memanggil onExpire', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useCountdown(null, 0, onExpire));
    expect(result.current.remainingMs).toBeNull();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(onExpire).not.toHaveBeenCalled();
  });
});
