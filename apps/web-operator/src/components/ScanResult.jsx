import { useEffect, useRef } from 'react';
import { Button, formatTime, Icon } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

const Person = ({ ticket }) => (
  <><small>Kursi</small><b className="seat">{ticket.seat_label}</b><span className="name">{ticket.passenger_name}</span></>
);

// Isi tiap hasil pindai. tone menentukan warna; ikon dan judul selalu menyertainya.
function describe({ kind, ticket, error }, trip) {
  return {
    ok: { tone: 'ok', icon: 'check', title: 'Tiket sah', body: <><Person ticket={ticket || {}} />{error && <p>{describeError(error)}</p>}</> },
    used: { tone: 'warn', icon: 'alert', title: 'Tiket sudah dipakai', body: <><Person ticket={ticket || {}} /><p>{ticket?.checked_in_at && `Naik pukul ${formatTime(ticket.checked_in_at)} WIB. `}Cocokkan nama dengan penumpang di depan Anda.</p></> },
    closed: { tone: 'warn', icon: 'clock', title: 'Di luar jam check-in', body: <><span className="say">Check-in dibuka 60 menit sebelum berangkat sampai pukul {formatTime(trip.departure_at)}.</span><p>Tiket ini belum tercatat naik.</p></> },
    invalid: { tone: 'no', icon: 'close', title: 'Tidak berlaku', body: <><span className="say">Tiket ini bukan untuk {trip.origin_city} ke {trip.destination_city} pukul {formatTime(trip.departure_at)}.</span><p>Minta penumpang memeriksa jadwal pada e-ticketnya.</p></> },
    foreign: { tone: 'no', icon: 'close', title: 'Bukan e-ticket', body: <><span className="say">QR ini bukan e-ticket NusaTrans.</span><p>Minta penumpang membuka e-ticket di menu Tiket.</p></> },
    unreadable: { tone: 'dark', icon: 'photo', title: 'QR tidak terbaca', body: <><span className="say">Tidak ada QR yang terbaca pada foto itu.</span><p>Ambil lagi lebih dekat, dan pastikan QR-nya terang dan tidak buram.</p></> },
    unloaded: { tone: 'dark', icon: 'refresh', title: 'Foto belum dibaca', body: <><span className="say">Pembaca QR belum terunduh.</span><p>Periksa koneksi, lalu ambil fotonya lagi.</p></> },
    failed: { tone: 'dark', icon: 'refresh', title: 'Belum dapat diperiksa', body: <><span className="say">Tiket ini belum diperiksa.</span><p>{describeError(error)}</p></> },
    lost: { tone: 'dark', icon: 'refresh', title: 'Belum pasti tercatat', body: <><Person ticket={ticket || {}} /><p>Koneksi terputus. Aman dicoba lagi, tidak akan tercatat dua kali.</p></> },
    revoked: { tone: 'dark', icon: 'lock', title: 'Penugasan berubah', body: <><span className="say">Anda tidak lagi bertugas di jadwal ini.</span><p>Hubungi admin bila ini keliru.</p></> }
  }[kind];
}

export function ScanResult({ scan, trip, passengersTo }) {
  const { result, saving, check, confirm, clear } = scan;
  const ref = useRef(null);
  const { kind } = result;
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [kind]);

  if (kind === 'checking' || kind === 'reading') {
    return <div className="result dark" role="status"><p className="verdict"><span className="spinner" aria-hidden="true" />{kind === 'reading' ? 'Membaca foto…' : 'Memeriksa tiket…'}</p></div>;
  }
  const { tone, icon, title, body } = describe(result, trip);
  return (
    <div className={`result ${tone}`} ref={ref} tabIndex={-1} aria-labelledby="scan-verdict" role="group">
      <div className="result-text" role="alert">
        <h2 className="verdict" id="scan-verdict"><Icon name={icon} />{title}</h2>
        <div className="who">{body}</div>
      </div>
      <div className="acts">
        {kind === 'ok' && <><Button loading={saving} onClick={confirm}>{saving ? 'Mencatat…' : 'Konfirmasi naik'}</Button><Button className="ghost" disabled={saving} onClick={clear}>Batal</Button></>}
        {kind === 'lost' && <><Button loading={saving} onClick={confirm}>{saving ? 'Mencoba lagi…' : 'Coba lagi'}</Button>{passengersTo && <Button className="ghost" to={passengersTo} replace>Lihat daftar penumpang</Button>}</>}
        {kind === 'failed' && <><Button onClick={() => check(result.code)}>Coba lagi</Button><Button className="ghost" onClick={clear}>Pindai berikutnya</Button></>}
        {kind === 'revoked' && <Button to="/">Ke Tugas saya</Button>}
        {['used', 'closed', 'invalid', 'foreign'].includes(kind) && <Button onClick={clear}>Pindai berikutnya</Button>}
        {['unreadable', 'unloaded'].includes(kind) && <Button onClick={clear}>Kembali</Button>}
      </div>
    </div>
  );
}
