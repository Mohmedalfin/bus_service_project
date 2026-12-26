import { matchesMedia, REDUCED_MOTION } from '@travel-booking/ui';

export const prefersReducedMotion = () => matchesMedia(REDUCED_MOTION);
export { useReducedMotion } from '@travel-booking/ui';
