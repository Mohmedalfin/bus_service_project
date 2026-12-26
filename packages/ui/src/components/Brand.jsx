import { BRAND } from './brand.js';

export function Brand() {
  return <b className="brand">{BRAND.lead}<span>{BRAND.accent}</span></b>;
}
