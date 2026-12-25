import { useLayoutEffect } from 'react';
import gsap from 'gsap';
import { prefersReducedMotion } from './reducedMotion.js';

/**
 * Memunculkan anak langsung `ref.current` berurutan (opacity + translateY) saat `key` berubah.
 * Hanya dekorasi: tidak dijalankan bila pengguna meminta reduced motion; elemen selalu berakhir terlihat.
 */
export function useStaggerIn(ref, key) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || prefersReducedMotion() || node.children.length === 0) {
      return undefined;
    }
    const tween = gsap.fromTo(
      node.children,
      { opacity: 0, y: 16 },
      { opacity: 1, y: 0, duration: 0.4, stagger: 0.06, ease: 'power2.out', clearProps: 'opacity,transform' }
    );
    return () => { tween.kill(); gsap.set(node.children, { clearProps: 'opacity,transform' }); };
  }, [ref, key]);
}
