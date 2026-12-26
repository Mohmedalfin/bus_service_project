// Format tampilan. Semua waktu dari server (UTC) ditampilkan dalam WIB (Asia/Jakarta), FE-10.
const WIB = 'Asia/Jakarta';
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: WIB, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: WIB, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: WIB, hour: '2-digit', hourCycle: 'h23' });

// IDR bilangan bulat, mis. 350000 -> "Rp350.000".
export function formatRupiah(amount) {
  return `Rp${Number(amount).toLocaleString('id-ID')}`;
}

export function formatTime(iso) {
  return timeFmt.format(new Date(iso));
}

// Kunci tanggal WIB "YYYY-MM-DD" untuk suatu instan waktu.
export function wibDateKey(date = new Date()) {
  return dateKeyFmt.format(date);
}

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(key, days) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dayParts(key) {
  const d = new Date(`${key}T12:00:00Z`);
  return { weekday: DAYS[d.getUTCDay()], day: String(d.getUTCDate()) };
}

// "Min, 20 Des 2026"
export function formatDateLong(key) {
  const d = new Date(`${key}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function durationLabel(startIso, endIso) {
  const minutes = Math.round((new Date(endIso) - new Date(startIso)) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '';
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} j` : '', m ? `${m} m` : ''].filter(Boolean).join(' ');
}

export function greeting(date = new Date()) {
  const hour = Number(hourFmt.format(date));
  if (hour < 11) {
    return 'Selamat pagi';
  }
  if (hour < 15) {
    return 'Selamat siang';
  }
  if (hour < 18) {
    return 'Selamat sore';
  }
  return 'Selamat malam';
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: WIB, day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// "30 Des 2026, 17:05 WIB"
export function formatDateTime(iso) {
  const parts = Object.fromEntries(dateTimeFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.year}, ${parts.hour}:${parts.minute} WIB`;
}

// "20 Des, 17:00" (WIB) untuk kartu tiket.
export function formatShortDateTime(iso) {
  const full = formatDateTime(iso); // "20 Des 2026, 17:00 WIB"
  return full.replace(/ \d{4},/, ',').replace(' WIB', '');
}

// Kode kota 3 huruf untuk tampilan tiket ("Surabaya" -> "SUB" tidak tersedia di API, jadi 3 huruf pertama).
export function cityCode(city) {
  return String(city).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || '---';
}

// Selisih hari kalender WIB antara dua instan (untuk penanda tiba "+1 hari").
export function dayDifference(startIso, endIso) {
  const at = (iso) => Date.parse(`${wibDateKey(new Date(iso))}T00:00:00Z`);
  return Math.round((at(endIso) - at(startIso)) / 86400000);
}

// "Baru saja", "5 menit lalu", "3 jam lalu", "Kemarin", lalu tanggal.
export function relativeTime(iso, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60000);
  if (minutes < 1) {
    return 'Baru saja';
  }
  if (minutes < 60) {
    return `${minutes} menit lalu`;
  }
  const days = dayDifference(iso, now);
  if (days <= 0) {
    return `${Math.floor(minutes / 60)} jam lalu`;
  }
  return days === 1 ? 'Kemarin' : formatDateLong(wibDateKey(new Date(iso)));
}
