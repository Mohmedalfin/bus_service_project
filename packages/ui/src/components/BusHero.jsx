import busImage from '../assets/img/bus-3d.webp';

// Ilustrasi bus. Diam: gerak hanya dipakai sebagai jawaban atas tindakan pengguna.
export function BusHero({ className = '' }) {
  return <img className={`bus ${className}`.trim()} src={busImage} alt="" width="640" height="504" />;
}
