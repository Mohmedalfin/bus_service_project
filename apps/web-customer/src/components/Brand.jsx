import { BRAND } from '../config/brand.js';

export function Brand({ size = 21 }) {
  return (
    <b className="brand" style={{ fontSize: size }}>
      {BRAND.lead}<span>{BRAND.accent}</span>
    </b>
  );
}
