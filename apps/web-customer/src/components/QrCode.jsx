import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

const QUIET = 4; // zona tenang standar (modul)

// Menggambar QR sebagai SVG inline dari string `value` (tanpa canvas/gambar/URL sehingga tidak masuk cache HTTP atau riwayat).
// Nilai tidak ditaruh di atribut DOM, dan tidak pernah dicatat; label aksesibilitas generik.
export function QrCode({ value, label = 'Kode QR tiket' }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (qr.isDark(y, x)) {
          d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
        }
      }
    }
    return { size: n + QUIET * 2, path: d };
  }, [value]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0B1A3D" />
    </svg>
  );
}
