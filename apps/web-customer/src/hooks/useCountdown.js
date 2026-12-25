import { useEffect, useRef, useState } from 'react';

/**
 * Hitung mundur menuju `expiresAt` (ISO UTC dari server) memakai jam server (`offsetMs`).
 * `onExpire` dipanggil sekali saat habis; pemanggil wajib memuat ulang status dari server dan
 * tidak boleh menganggap kursi masih milik pengguna (FE-04).
 */
export function useCountdown(expiresAt, offsetMs, onExpire) {
  const target = expiresAt ? Date.parse(expiresAt) : NaN;
  const compute = () => (Number.isFinite(target) ? Math.max(0, target - (Date.now() + offsetMs)) : null);
  const [remaining, setRemaining] = useState(compute);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;
  const firedFor = useRef(null);

  useEffect(() => {
    firedFor.current = null;
    if (!Number.isFinite(target)) {
      setRemaining(null);
      return undefined;
    }
    const tick = () => {
      const left = Math.max(0, target - (Date.now() + offsetMs));
      setRemaining(left);
      if (left === 0 && firedFor.current !== target) {
        firedFor.current = target;
        expireRef.current?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target, offsetMs]);

  const total = remaining === null ? null : Math.ceil(remaining / 1000);
  return { remainingMs: remaining, minutes: total === null ? null : Math.floor(total / 60), seconds: total === null ? null : total % 60 };
}
