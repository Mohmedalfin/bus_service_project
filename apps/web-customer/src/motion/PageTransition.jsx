import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { useMotion } from './MotionProvider.jsx';

// Masuknya layar: konten dirender penuh lebih dulu, animasi hanya transform + opacity.
export function PageTransition({ children }) {
  const ref = useRef(null);
  const { reduced } = useMotion();

  useLayoutEffect(() => {
    if (reduced || !ref.current) {
      return undefined;
    }
    const tween = gsap.fromTo(ref.current, { opacity: 0, y: 12 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' });
    return () => tween.kill();
  }, [reduced]);

  return <div ref={ref}>{children}</div>;
}
