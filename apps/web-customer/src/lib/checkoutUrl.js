import { CHECKOUT_HOSTS } from '../config/env.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

/**
 * Pertahanan berlapis: backend sudah memvalidasi URL checkout, tetapi klien tetap hanya
 * mengarahkan ke host checkout yang diizinkan (HTTPS; HTTP hanya loopback pada mode dev).
 */
export function isTrustedCheckoutUrl(raw, { hosts = CHECKOUT_HOSTS, dev = import.meta.env.DEV } = {}) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
    return false;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password || !hosts.includes(url.hostname.toLowerCase())) {
    return false;
  }
  return url.protocol === 'https:' || (dev && url.protocol === 'http:' && LOOPBACK.has(url.hostname.toLowerCase()));
}

// Dipisah agar dapat diganti pada test; tidak pernah mencatat URL (checkout URL diperlakukan seperti rahasia).
export const navigation = {
  goTo(url) {
    globalThis.location.assign(url);
  }
};
