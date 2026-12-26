import { StateMessage } from '@travel-booking/ui';

// Layar yang tahapnya belum dikerjakan. Sengaja tidak menampilkan contoh data agar tidak disangka sudah terhubung.
export function PendingPage({ screen }) {
  return (
    <>
      <h1 className="title page-title"><b>{screen.label}</b></h1>
      <section className="card">
        <StateMessage icon={screen.icon} title="Layar ini belum tersedia">
          {screen.about} Dikerjakan pada tahap {screen.phase}.
        </StateMessage>
      </section>
    </>
  );
}
