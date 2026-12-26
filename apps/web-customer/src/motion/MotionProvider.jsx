import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import gsap from 'gsap';
import Lenis from 'lenis';
import { PageScrollContext } from '@travel-booking/ui';
import { useReducedMotion } from './reducedMotion.js';

const MotionContext = createContext({ lenis: null, reduced: true });

// Lenis hanya untuk scroll halaman dan digerakkan oleh ticker GSAP (satu loop rAF).
// Dengan prefers-reduced-motion: Lenis tidak dibuat dan semua durasi GSAP menjadi 0.
export function MotionProvider({ children }) {
  const reduced = useReducedMotion();
  const [lenis, setLenis] = useState(null);

  useEffect(() => {
    gsap.defaults({ duration: reduced ? 0 : 0.4, ease: 'power2.out' });
    if (reduced) {
      setLenis(null);
      return undefined;
    }
    const instance = new Lenis({ lerp: 0.1, smoothWheel: true });
    const tick = (time) => instance.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    setLenis(instance);
    return () => {
      gsap.ticker.remove(tick);
      instance.destroy();
      setLenis(null);
    };
  }, [reduced]);

  const value = useMemo(() => ({ lenis, reduced }), [lenis, reduced]);
  return <MotionContext.Provider value={value}><PageScrollContext.Provider value={lenis}>{children}</PageScrollContext.Provider></MotionContext.Provider>;
}

export function useMotion() {
  return useContext(MotionContext);
}
