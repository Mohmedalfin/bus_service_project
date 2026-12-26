import { useRef } from 'react';
import { Button } from '@travel-booking/ui';
import { useCamera } from '../hooks/useCamera.js';
import { readPhoto } from '../lib/readQr.js';

const PROBLEM = {
  denied: ['Kamera tidak diizinkan', 'Izinkan kamera untuk halaman ini di pengaturan browser, atau pakai foto.'],
  missing: ['Kamera tidak ditemukan', 'Perangkat ini tidak punya kamera yang dapat dipakai. Pakai foto QR sebagai gantinya.'],
  insecure: ['Kamera tidak tersedia di alamat ini', 'Browser hanya membuka kamera lewat HTTPS. Pakai foto QR sebagai gantinya.'],
  failed: ['Kamera tidak dapat dibuka', 'Kamera mungkin sedang dipakai aplikasi lain. Coba lagi, atau pakai foto.']
};

// Kamera pemindai. Hasilnya (children) menutup gambar kamera; pembacaan berhenti selama hasil tampil.
export function ScanPanel({ scan, tally, children }) {
  const { videoRef, status, retry } = useCamera({ paused: scan.result !== null, onCode: scan.check });
  const fileRef = useRef(null);
  const problem = PROBLEM[status];

  async function onPhoto(event) {
    const [file] = event.target.files;
    event.target.value = ''; // foto yang sama dapat dipilih lagi
    if (file) {
      scan.check(await readPhoto(file));
    }
  }

  return (
    <section className="cam" aria-label="Pindai tiket">
      <video ref={videoRef} muted playsInline aria-hidden="true" hidden={Boolean(problem)} />
      {status === 'ready' && <span className="aim" aria-hidden="true" />}
      {problem ? (
        <div className="cam-problem" role="alert">
          <h2>{problem[0]}</h2>
          <p>{problem[1]}</p>
          {status !== 'insecure' && <Button className="ghost" icon="refresh" onClick={retry}>Coba kamera lagi</Button>}
        </div>
      ) : <p className="cam-tip" role="status">{status === 'ready' ? 'Arahkan ke QR pada e-ticket' : 'Menyalakan kamera…'}</p>}
      <div className="cam-foot">
        <p>{tally && <><b>{tally.boarded} dari {tally.total}</b><span>sudah naik</span></>}</p>
        <Button icon="photo" onClick={() => fileRef.current.click()}>Pakai foto</Button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} aria-label="Foto QR" />
      </div>
      {children}
    </section>
  );
}
