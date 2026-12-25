import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { createBooking } from '../api/bookings.js';
import { describeError, fieldErrors } from '../api/errors.js';
import { clearDraft, loadDraft, updateDraft } from '../booking/draft.js';
import { Stepper } from '../components/Stepper.jsx';
import { TripRoute } from '../components/TripRoute.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { TextField } from '../components/ui/TextField.jsx';
import { PageHeader } from '../layout/PageHeader.jsx';
import { focusFirstError } from '../lib/focusFirstError.js';
import { formatDateLong, formatRupiah, formatTime, wibDateKey } from '../lib/format.js';
import { newUuid } from '../lib/uuid.js';
import { emailError, nameError, onlyErrors, phoneError } from '../lib/validators.js';
import { useSession } from '../session/SessionProvider.jsx';

// Galat definitif: server menolak tanpa membuat hold; percobaan berikutnya wajib memakai kunci baru (PRD-05 §7).
const DEFINITIVE = new Set(['PRICE_CHANGED', 'SEAT_UNAVAILABLE', 'SCHEDULE_NOT_BOOKABLE', 'BOOKING_CUTOFF_PASSED', 'IDEMPOTENCY_CONFLICT']);
const BACK_TO_SEATS = new Set(['PRICE_CHANGED', 'SEAT_UNAVAILABLE', 'SCHEDULE_NOT_BOOKABLE', 'BOOKING_CUTOFF_PASSED']);

const passengerField = (i) => `items[${i}].passenger_name`;

function validate(passengers, contact) {
  return onlyErrors({
    ...Object.fromEntries(passengers.map((name, i) => [passengerField(i), nameError(name, 'Nama penumpang')])),
    'contact.name': nameError(contact.name, 'Nama pemesan'),
    'contact.email': emailError(contact.email),
    'contact.phone': phoneError(contact.phone)
  });
}

// Layar 05 · Data penumpang & ringkasan (PUB-29). Total ditampilkan sebagai perkiraan; server menghitung total final.
export function PassengersPage() {
  const navigate = useNavigate();
  const { token, user } = useSession();
  const draft = useMemo(() => loadDraft(), []);
  const [passengers, setPassengers] = useState(() => (draft ? draft.seats.map(() => '') : []));
  const [contact, setContact] = useState(() => ({ name: user?.full_name || '', email: user?.email || '', phone: user?.phone || '' }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [backToSeats, setBackToSeats] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const formRef = useRef(null);

  if (!draft) {
    return <Navigate to="/cari" replace />;
  }
  const { trip, seats, unitPrice } = draft;
  const dateKey = wibDateKey(new Date(trip.departureAt));
  const estimate = unitPrice * seats.length;
  const clear = (name) => setErrors((prev) => ({ ...prev, [name]: undefined }));
  const bindContact = (key) => ({
    id: `contact-${key}`, name: `contact.${key}`, value: contact[key], error: errors[`contact.${key}`],
    onChange: (e) => { setContact((c) => ({ ...c, [key]: e.target.value })); clear(`contact.${key}`); }
  });

  async function submit(event) {
    event.preventDefault();
    if (submittingRef.current) {
      return; // cegah klik ganda
    }
    const found = validate(passengers, contact);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(formRef.current);
      return;
    }
    const items = seats.map((s, i) => ({ ...s, passengerName: passengers[i].trim() }));
    const payload = {
      scheduleId: draft.scheduleId,
      expectedUnitPrice: unitPrice,
      items,
      contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() }
    };
    // Satu Idempotency-Key per niat pesan (FE-03): dipakai ulang untuk retry payload identik (juga setelah muat ulang),
    // diganti bila payload berubah atau server menolak secara definitif.
    const signature = JSON.stringify(payload);
    let intent = loadDraft()?.intent; // dibaca segar: `draft` di memori tidak melihat niat yang disimpan percobaan sebelumnya
    if (!intent || intent.signature !== signature) {
      intent = { key: newUuid(), signature };
      updateDraft({ intent });
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data } = await createBooking(payload, { token, idempotencyKey: intent.key });
      clearDraft();
      navigate(`/pesanan/${data.id}/bayar`, { replace: true });
    } catch (error) {
      if (DEFINITIVE.has(error.code)) {
        updateDraft({ intent: null });
      }
      setErrors(fieldErrors(error));
      setBackToSeats(BACK_TO_SEATS.has(error.code));
      setFormError(error.code === 'NETWORK_ERROR' || error.code === 'CLIENT_TIMEOUT'
        ? `${describeError(error)} Tekan "Buat Pesanan" lagi: percobaan ulang aman dan tidak akan menggandakan pesanan.`
        : describeError(error));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const seatsPath = `/trip/${draft.scheduleId}/kursi?pax=${draft.pax}`;
  return (
    <form className="page page-flow" onSubmit={submit} ref={formRef} noValidate>
      <PageHeader title="Detail Pemesanan" backTo={seatsPath} />
      <Stepper current={2} />
      <div className="flow">
        <div className="flow-main stack">
          <section className="card">
            <div className="title-row"><h2 className="heading">{trip.originCity} → {trip.destinationCity}</h2><span className="strong">Kursi {seats.map((s) => s.seatLabel).join(', ')}</span></div>
            <p className="muted">{formatDateLong(dateKey)}, {formatTime(trip.departureAt)} WIB</p>
            <TripRoute departureAt={trip.departureAt} arrivalAt={trip.arrivalAt} origin={trip.originCity} destination={trip.destinationCity} />
          </section>
          <section className="card form">
            <h2 className="heading">Penumpang</h2>
            {seats.map((seat, i) => (
              <TextField
                key={seat.scheduleSeatId} id={`passenger-${i}`} name={passengerField(i)} icon="user" label={`Nama lengkap, kursi ${seat.seatLabel}`} autoComplete="off" maxLength={120} error={errors[passengerField(i)]}
                value={passengers[i]} onChange={(e) => { setPassengers((p) => p.map((v, k) => (k === i ? e.target.value : v))); clear(passengerField(i)); }}
              />
            ))}
          </section>
          <section className="card form">
            <h2 className="heading">Kontak pemesan</h2>
            <TextField {...bindContact('name')} label="Nama pemesan" icon="user" autoComplete="name" maxLength={120} />
            <TextField {...bindContact('email')} label="Email" icon="mail" type="email" inputMode="email" autoComplete="email" maxLength={254} />
            <TextField {...bindContact('phone')} label="Telepon" icon="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={32} />
          </section>
          <p className="muted small page-note">Kursi ditahan 15 menit setelah pesanan dibuat. Total final dihitung server.</p>
        </div>

        <aside className="action-bar" aria-label="Ringkasan harga">
          {formError && <Alert tone="bad" role="alert" action={backToSeats && <Link to={seatsPath}>Pilih kursi lagi</Link>}>{formError}</Alert>}
          <dl className="action-sum">
            <div><dt>Perkiraan total</dt><dd className="muted small">{seats.length} kursi × {formatRupiah(unitPrice)}</dd></div>
            <div><dt className="sr-only">Jumlah</dt><dd className="price">{formatRupiah(estimate)}</dd></div>
          </dl>
          <Button type="submit" block loading={submitting}>{submitting ? 'Membuat pesanan…' : 'Buat Pesanan'}</Button>
        </aside>
      </div>
    </form>
  );
}
