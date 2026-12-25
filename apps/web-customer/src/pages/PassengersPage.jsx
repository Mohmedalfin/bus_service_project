import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { createBooking } from '../api/bookings.js';
import { describeError, fieldErrors } from '../api/errors.js';
import { clearDraft, loadDraft, updateDraft } from '../booking/draft.js';
import { Icon } from '../components/Icon.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { MAX_SEATS } from '../config/search.js';
import { formatDateLong, formatRupiah, formatTime, wibDateKey } from '../lib/format.js';
import { newUuid } from '../lib/uuid.js';
import { useSession } from '../session/SessionProvider.jsx';

const PHONE_RE = /^[+0-9][0-9\s()-]{5,31}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Galat definitif: server menolak tanpa membuat hold; percobaan berikutnya wajib memakai kunci baru (PRD-05 §7).
const DEFINITIVE = new Set(['PRICE_CHANGED', 'SEAT_UNAVAILABLE', 'SCHEDULE_NOT_BOOKABLE', 'BOOKING_CUTOFF_PASSED', 'IDEMPOTENCY_CONFLICT']);
const BACK_TO_SEATS = new Set(['PRICE_CHANGED', 'SEAT_UNAVAILABLE', 'SCHEDULE_NOT_BOOKABLE', 'BOOKING_CUTOFF_PASSED']);

function validate(passengers, contact) {
  const errors = {};
  passengers.forEach((name, i) => {
    const n = name.trim();
    if (!n || n.length > 120) {
      errors[`items[${i}].passenger_name`] = 'Nama penumpang wajib diisi (maksimal 120 karakter).';
    }
  });
  if (!contact.name.trim() || contact.name.trim().length > 120) {
    errors['contact.name'] = 'Nama pemesan wajib diisi (maksimal 120 karakter).';
  }
  const email = contact.email.trim();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    errors['contact.email'] = 'Format email tidak valid.';
  }
  const phone = contact.phone.trim();
  if (!phone || phone.length > 32 || !PHONE_RE.test(phone)) {
    errors['contact.phone'] = 'Nomor telepon tidak valid.';
  }
  return errors;
}

function Field({ id, icon, label, error, children }) {
  return (
    <div className="field-block">
      <label className="field" htmlFor={id}>
        <Icon name={icon} />
        <span className="field-body"><span className="label">{label}</span>{children}</span>
      </label>
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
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

  if (!draft) {
    return <Navigate to="/cari" replace />;
  }
  const { trip, seats, unitPrice } = draft;
  const dateKey = wibDateKey(new Date(trip.departureAt));
  const estimate = unitPrice * seats.length;
  const bind = (id, name) => ({ id, name, 'aria-invalid': errors[name] ? 'true' : undefined, 'aria-describedby': errors[name] ? `${id}-error` : undefined });

  async function submit(event) {
    event.preventDefault();
    if (submittingRef.current) {
      return; // cegah klik ganda
    }
    const found = validate(passengers, contact);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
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

  return (
    <form className="page passengers-page" onSubmit={submit} noValidate>
      <Topbar title="Detail Pemesanan" backTo={`/trip/${draft.scheduleId}/kursi?pax=${draft.pax}`} />
      <Stepper current={2} />
      <div className="card summary">
        <div className="row">
          <div>
            <div className="value">{trip.originCity} → {trip.destinationCity}</div>
            <div className="label" style={{ marginTop: 2 }}>{formatDateLong(dateKey)} · {formatTime(trip.departureAt)} WIB · {trip.vehicleType === 'TRAVEL' ? 'Travel' : 'Bus'}</div>
          </div>
          <span className="tag" style={{ margin: 0 }}>{seats.map((s) => s.seatLabel).join(' · ')}</span>
        </div>
      </div>
      <div className="card">
        <div className="row"><b style={{ fontSize: 14 }}>Penumpang</b><span className="label">{seats.length} dari {MAX_SEATS} maks.</span></div>
        <div style={{ marginTop: 12 }}>
          {seats.map((seat, i) => {
            const name = `items[${i}].passenger_name`;
            return (
              <Field key={seat.scheduleSeatId} id={`passenger-${i}`} icon="user" label={`Kursi ${seat.seatLabel} · Nama lengkap`} error={errors[name]}>
                <input className="value" type="text" autoComplete="off" maxLength={120} value={passengers[i]} onChange={(e) => setPassengers((p) => p.map((v, k) => (k === i ? e.target.value : v)))} {...bind(`passenger-${i}`, name)} />
              </Field>
            );
          })}
        </div>
      </div>
      <div className="card">
        <b style={{ fontSize: 14 }}>Kontak pemesan</b>
        <div style={{ marginTop: 12 }}>
          <Field id="contact-name" icon="user" label="Nama pemesan" error={errors['contact.name']}>
            <input className="value" type="text" autoComplete="name" maxLength={120} value={contact.name} onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))} {...bind('contact-name', 'contact.name')} />
          </Field>
          <Field id="contact-email" icon="mail" label="Email" error={errors['contact.email']}>
            <input className="value" type="email" inputMode="email" autoComplete="email" maxLength={254} value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} {...bind('contact-email', 'contact.email')} />
          </Field>
          <Field id="contact-phone" icon="phone" label="Telepon" error={errors['contact.phone']}>
            <input className="value" type="tel" inputMode="tel" autoComplete="tel" maxLength={32} value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} {...bind('contact-phone', 'contact.phone')} />
          </Field>
        </div>
      </div>
      <div className="bottombar">
      {formError && (
        <div className="form-error bar-error" role="alert">
          {formError}
          {backToSeats && <> <Link to={`/trip/${draft.scheduleId}/kursi?pax=${draft.pax}`} className="form-error-link">Pilih kursi lagi</Link></>}
        </div>
      )}

        <div className="row" style={{ marginBottom: 10 }}>
          <div>
            <div className="label">Perkiraan total</div>
            <div className="label" style={{ fontSize: 11.5 }}>{seats.length} kursi × {formatRupiah(unitPrice)}</div>
          </div>
          <span className="price" style={{ fontSize: 22, color: 'var(--blue-600)' }}>{formatRupiah(estimate)}</span>
        </div>
        <p className="notice info"><Icon name="info" className="sm" />Kursi ditahan 15 menit setelah pesanan dibuat. Total final dihitung server.</p>
        <button type="submit" className="btn" disabled={submitting}>{submitting ? 'Membuat pesanan…' : 'Buat Pesanan'}</button>
      </div>
    </form>
  );
}
