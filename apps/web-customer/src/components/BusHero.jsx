import busImage from '../assets/img/bus-3d.webp';

export function BusHero({ className = '' }) {
  return (
    <div className={`bus-wrap ${className}`.trim()}>
      <img className="bus-img" src={busImage} alt="" width="640" height="504" />
      <div className="bus-ground" />
    </div>
  );
}
