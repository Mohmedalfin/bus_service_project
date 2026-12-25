import { matchesMedia, useMediaQuery } from '../hooks/useMediaQuery.js';

const QUERY = '(prefers-reduced-motion: reduce)';

export const prefersReducedMotion = () => matchesMedia(QUERY);
export const useReducedMotion = () => useMediaQuery(QUERY);
