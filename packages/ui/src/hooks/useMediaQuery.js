import { useEffect, useState } from 'react';

export function matchesMedia(query) {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

// Mengikuti perubahan media query selama aplikasi berjalan.
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => matchesMedia(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mql = window.matchMedia(query);
    const onChange = (event) => setMatches(event.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

// Batas ponsel/tablet; sama dengan @media (min-width: 768px) di styles/.
export const useIsWide = () => useMediaQuery('(min-width: 768px)');

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
export const useReducedMotion = () => useMediaQuery(REDUCED_MOTION);
