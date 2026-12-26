import { useCallback, useEffect, useRef, useState } from 'react';
import { loadDecoder, readFrame } from '../lib/readQr.js';

const EVERY_MS = 150;
const SAME_CODE_MS = 1500;

const REASON = { NotAllowedError: 'denied', NotFoundError: 'missing', OverconstrainedError: 'missing', DecoderError: 'unloaded' };

/**
 * Kamera belakang dan pembaca QR selama komponennya terpasang dan halaman terlihat. `paused` menahan pembacaan tanpa
 * mematikan kamera. QR yang sama tidak dilaporkan lagi sebelum hilang dari depan kamera (PRD-11 OP-02).
 * status: starting | ready | denied | missing | insecure | failed | unloaded (pembaca QR gagal diunduh)
 */
export function useCamera({ paused, onCode }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState('starting');
  const [attempt, setAttempt] = useState(0);
  const live = useRef({});
  live.current = { paused, onCode };
  const seen = useRef({ code: null, at: 0 });

  useEffect(() => {
    if (!paused) {
      seen.current.at = Date.now(); // tiket yang baru diperiksa biasanya masih di depan kamera
    }
  }, [paused]);

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('insecure'); // browser menyembunyikan kamera di luar HTTPS dan localhost
      return undefined;
    }
    const canvas = document.createElement('canvas');
    let stream = null;
    let timer;
    let run = 0; // membatalkan permintaan kamera yang selesai terlambat

    function stop() {
      run += 1;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    }

    async function tick(mine) {
      const video = videoRef.current;
      if (!live.current.paused && video?.videoWidth) {
        const code = await readFrame(video, canvas).catch(() => null);
        if (mine !== run) {
          return;
        }
        if (code && !live.current.paused) {
          const repeated = code === seen.current.code && Date.now() - seen.current.at < SAME_CODE_MS;
          seen.current = { code, at: Date.now() };
          if (!repeated) {
            live.current.onCode(code);
          }
        }
      }
      timer = setTimeout(() => tick(mine), EVERY_MS);
    }

    async function start() {
      stop();
      const mine = run;
      setStatus('starting');
      try {
        const next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 } } });
        if (mine !== run) {
          next.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = next;
        next.getVideoTracks()[0].addEventListener('ended', () => { if (mine === run) { stop(); setStatus('failed'); } });
        videoRef.current.srcObject = next;
        await videoRef.current.play();
        await loadDecoder().catch(() => { throw Object.assign(new Error('Pembaca QR gagal diunduh'), { name: 'DecoderError' }); });
        if (mine === run) {
          setStatus('ready');
          tick(mine);
        }
      } catch (error) {
        if (mine === run) {
          stop();
          setStatus(REASON[error.name] || 'failed');
        }
      }
    }

    const onVisibility = () => { if (document.visibilityState === 'visible') { start(); } else { stop(); } };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [attempt]);

  return { videoRef, status, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
