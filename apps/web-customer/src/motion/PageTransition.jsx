import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { useMotion } from './MotionProvider.jsx';

// Masuknya layar hanya memakai opacity. `transform` sengaja dihindari: ia menjadi acuan `position: fixed/sticky`
// keturunannya sehingga bilah aksi akan melompat selama animasi.
export function PageTransition({ children }) {
  const ref = useRef(null);
  const { reduced } = useMotion();

  useLayoutEffect(() => {
    if (reduced || !ref.current) {
      return undefined;
    }
    const tween = gsap.fromTo(ref.current, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'none', clearProps: 'opacity' });
    return () => tween.kill();
  }, [reduced]);

  return <div className="page-transition" ref={ref}>{children}</div>;
}
