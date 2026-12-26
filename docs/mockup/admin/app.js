// Mockup admin: navigasi hash, tanpa API. Perubahan hanya hidup di memori dan hilang saat dimuat ulang.
const P = {
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z"/>', cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  bus: '<rect x="4" y="3.5" width="16" height="14" rx="3"/><path d="M4 11h16M7 20v-2.5M17 20v-2.5"/><circle cx="8" cy="14.2" r=".8"/><circle cx="16" cy="14.2" r=".8"/>',
  van: '<path d="M3 16V9a3 3 0 013-3h8l5 5v5a1 1 0 01-1 1H4a1 1 0 01-1-1z"/><circle cx="8" cy="17.5" r="1.8" fill="#fff"/><circle cx="16.5" cy="17.5" r="1.8" fill="#fff"/><path d="M14 6v5h5"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 000-7H9a3.5 3.5 0 010-7h6.5"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.3-5.2 6.5-5.2s5.7 1.7 6.5 5.2M16 4.8a3.5 3.5 0 010 6.4M18 15c2 .6 3.3 2.2 3.8 5"/>',
  ticket: '<path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H6a2 2 0 01-2-2v-3a2 2 0 000-4z"/><path d="M14 5v2.5M14 10.8v2.4M14 16.5V19"/>', wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
  logout: '<path d="M14 4H7a2 2 0 00-2 2v12a2 2 0 002 2h7M10.5 12H20M16.5 8.5L20 12l-3.5 3.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', chev: '<path d="M9 6l6 6-6 6"/>', prev: '<path d="M15 6l-6 6 6 6"/>', back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16v.01"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>', refresh: '<path d="M20 12a8 8 0 11-2.3-5.7M20 4v4.5h-4.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>', edit: '<path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19zM14.5 6.5l3 3"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', wheel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M3.8 11h5.5M14.7 11h5.5M12 14v6.5"/>', report: '<path d="M6 3.5h8l4.5 4.5V19a1.5 1.5 0 01-1.5 1.5H6A1.5 1.5 0 014.5 19V5A1.5 1.5 0 016 3.5zM14 3.5V8h4.5M8.5 17v-3M11.5 17v-5.5M14.5 17v-2"/>', download: '<path d="M12 4v11M7.5 11L12 15.5 16.5 11M5 19.5h14"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'
};
const icon = (n, c = '') => `<svg class="icon ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const $ = (s, r = document) => r.querySelector(s);
const wib = (ms) => new Date(ms + 7 * HOUR);
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const two = (n) => String(n).padStart(2, '0');
const time = (ms) => `${two(wib(ms).getUTCHours())}:${two(wib(ms).getUTCMinutes())}`;
const date = (ms) => `${wib(ms).getUTCDate()} ${MONTHS[wib(ms).getUTCMonth()]}`;
const dayDate = (ms) => `${DAYS[wib(ms).getUTCDay()]}, ${date(ms)}`;
const rp = (n) => `Rp${n.toLocaleString('id-ID')}`;
const code = (id) => `BKG-${id.toUpperCase()}`;
const by = (list, id) => list.find((x) => x.id === id);
const dayStart = (ms) => { const d = wib(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * HOUR; };
const plusDays = (a, b) => Math.round((dayStart(b) - dayStart(a)) / (24 * HOUR));

const S_SCH = { DRAFT: ['Draf', 'wait'], PUBLISHED: ['Dijual', 'ok'], CANCELLED: ['Dibatalkan', 'off'], DEPARTED: ['Berangkat', 'info'], COMPLETED: ['Selesai', 'off'] };
const S_BOOK = { CREATING: ['Menyiapkan', 'wait'], PENDING_PAYMENT: ['Menunggu bayar', 'wait'], CONFIRMING: ['Memverifikasi', 'wait'], CLOSING: ['Membatalkan', 'wait'], CONFIRMED: ['Terkonfirmasi', 'ok'], EXPIRED: ['Kedaluwarsa', 'off'], CANCELLED: ['Dibatalkan', 'off'], FAILED: ['Gagal dibuat', 'off'], PAYMENT_EXCEPTION: ['Bermasalah', 'bad'] };
const S_PAY = { INITIATING: ['Menyiapkan', 'wait'], PENDING: ['Menunggu', 'wait'], UNKNOWN: ['Belum pasti', 'wait'], SUCCESS: ['Berhasil', 'ok'], FAILED: ['Gagal', 'bad'], EXPIRED: ['Kedaluwarsa', 'off'], CANCELLED: ['Dibatalkan', 'off'] };
const S_CASE = { OPEN: ['Terbuka', 'bad'], NEEDS_REVIEW: ['Perlu ditinjau', 'wait'], RESOLVED: ['Selesai', 'ok'] };
const REASON = { LATE_PAYMENT: ['Pembayaran terlambat', 'Dana masuk setelah batas waktu kursi habis. Kursi tidak diambil kembali dan tiket tidak terbit.'], PAYMENT_TIME_UNVERIFIED: ['Waktu bayar belum pasti', 'Penyedia menyatakan berhasil, tetapi waktu pembayarannya tidak dapat dipastikan.'], AMOUNT_MISMATCH: ['Nominal tidak cocok', 'Nominal dari penyedia berbeda dengan total pesanan.'], POST_CONFIRMATION_ANOMALY: ['Berubah setelah lunas', 'Status dari penyedia berubah setelah pesanan terkonfirmasi.'] };
const badge = ([label, tone]) => `<span class="badge tone-bg-${tone}">${label}</span>`;
const line = (r) => `<span class="routeline">${r.origin_city}<i aria-hidden="true"></i><span class="sr-only">ke</span>${r.destination_city}</span>`;
const meter = (s) => { const c = by(FLEETS, s.fleet_id).seats.length; return `<div class="meter" style="--v:${(s.sold / c) * 100}%"><span>${s.sold} dari ${c} terisi</span><i aria-hidden="true"></i></div>`; };

const NAV = [
  ['Operasional', [['ringkasan', 'Ringkasan', 'home'], ['jadwal', 'Jadwal', 'cal'], ['laporan', 'Laporan', 'report']]],
  ['Transaksi', [['pesanan', 'Pesanan', 'ticket'], ['pembayaran', 'Pembayaran', 'wallet']]],
  ['Data dasar', [['armada', 'Armada', 'bus'], ['rute', 'Rute', 'route'], ['petugas', 'Petugas', 'users']]]
];
const openCases = () => location.hash.includes('contoh=sebagian') ? 0 : CASES.filter((c) => c.status !== 'RESOLVED').length;
function shell(active, body) {
  return `<div class="shell">
  <header class="topbar"><button class="icon-btn" data-act="menu" aria-label="Buka menu">${icon('menu')}</button><span class="brand">Nusa<span>Trans</span></span><span class="avatar">AD</span></header>
  <aside class="side"><a class="side-brand" href="#ringkasan"><span class="brand full">Nusa<span>Trans</span></span><span class="brand short">N<span>T</span></span></a>
  <nav aria-label="Navigasi utama">${NAV.map(([g, items]) => `<p class="side-group">${g}</p>${items.map(([k, l, i]) => `<a class="side-link ${k === active ? 'on' : ''}" href="#${k}" ${k === active ? 'aria-current="page"' : ''} title="${l}">${icon(i)}<span class="side-text">${l}</span>${k === 'pembayaran' && openCases() ? `<span class="count-pill"><span class="sr-only">Kasus terbuka: </span>${openCases()}</span>` : ''}</a>`).join('')}`).join('')}</nav>
  <div class="side-user"><span class="avatar">AD</span><div><b>Admin Demo</b><span class="muted small">admin@example.test</span></div><button class="icon-btn" data-act="logout" aria-label="Keluar" title="Keluar">${icon('logout')}</button></div></aside>
  <main class="main" id="main">${body}</main></div>`;
}
const head = (a, b, end = '') => `<div class="head"><h1 class="title">${a} <b>${b}</b></h1><div class="head-end">${end}</div></div>`;
const seg = (name, items, on, label) => `<div class="options options-segmented" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" class="${v === on ? 'on' : ''}" aria-pressed="${v === on}" data-set="${name}:${v}">${l}</button>`).join('')}</div>`;
const chips = (name, items, on, label) => `<div class="options options-chips" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" class="${v === on ? 'on' : ''}" aria-pressed="${v === on}" data-set="${name}:${v}">${l}</button>`).join('')}</div>`;
const foot = () => `<div class="table-foot"><span>Halaman 1</span><div><button class="btn btn-sm btn-secondary" disabled>Sebelumnya</button><button class="btn btn-sm btn-secondary" disabled>Berikutnya</button></div></div>`;
const empty = (t, d, act = '') => `<div class="state">${icon('info', 'lg')}<p class="heading">${t}</p><p class="muted">${d}</p>${act ? `<div class="state-action">${act}</div>` : ''}</div>`;

const ui = { periode: 'hari', tampil: innerWidth < 768 ? 'daftar' : 'papan', status: 'SEMUA', pesanan: 'SEMUA', bayar: 'transaksi', offset: 1, span: 3, jenis: 'bulanan', bulan: 10, tahun: 2026, form: null, layout: null };

/* ---------- Ringkasan ---------- */
function ringkasan(q) {
  const m = { ...METRICS[ui.periode] };
  const partial = q.get('contoh') === 'sebagian';
  if (partial) { m.payment_gross_idr = null; m.payment_cases_open = null; }
  const v = (x, f = (n) => n.toLocaleString('id-ID')) => (x === null ? '<span class="na">Tidak tersedia</span>' : f(x));
  const today = SCHEDULES.filter((s) => plusDays(NOW, s.departure_at) === 0 && s.status !== 'CANCELLED').sort((a, b) => a.departure_at - b.departure_at);
  let nowDone = false;
  const rows = today.map((s) => { const r = by(ROUTES, s.route_id); const f = by(FLEETS, s.fleet_id); const past = s.departure_at < NOW; const mark = !past && !nowDone ? ((nowDone = true), `<div class="now-row">Sekarang ${time(NOW)}</div>`) : '';
    return `${mark}<a class="dep ${past ? 'past' : ''}" href="#jadwal/${s.id}"><span class="dep-time">${time(s.departure_at)}</span><span><b>${r.origin_city} ke ${r.destination_city}</b><span class="muted small"><span class="compact">${f.name}, </span>${r.boarding_point}</span></span><span class="dep-fleet"><b>${f.name}</b><span class="muted small">${f.fleet_code}</span></span>${meter(s)}${badge(S_SCH[s.status])}</a>`; }).join('');
  const drafts = SCHEDULES.filter((s) => s.status === 'DRAFT' && s.departure_at > NOW && s.departure_at - NOW < 36 * HOUR).sort((a, b) => a.departure_at - b.departure_at);
  const todo = [
    ...(partial ? [] : CASES.filter((c) => c.status !== 'RESOLVED').map((c) => [`#pembayaran/kasus/${c.id}`, 'alert', 'bad', REASON[c.reason][0], `${code(c.booking_id)}, ${rp(c.amount)}`])),
    ...drafts.map((s) => { const r = by(ROUTES, s.route_id); return [`#jadwal/${s.id}`, 'clock', 'wait', `Draf berangkat ${plusDays(NOW, s.departure_at) ? 'besok' : 'hari ini'} ${time(s.departure_at)}`, `${r.origin_city} ke ${r.destination_city}, belum dijual`]; })
  ];
  const max = Math.max(...Object.values(m.breakdown));
  return shell('ringkasan', `${head('Ringkasan', 'Operasional', `${seg('periode', [['hari', 'Hari ini'], ['minggu', '7 hari'], ['bulan', '30 hari']], ui.periode, 'Periode')}<button class="icon-btn" aria-label="Muat ulang" title="Data per ${time(NOW)} WIB">${icon('refresh')}</button>`)}
  ${partial ? `<div class="alert tone-bg-wait" style="margin-bottom:20px">${icon('alert')}<div>Data pembayaran sedang tidak tersedia. Angka lain tetap berlaku.</div></div>` : ''}
  <dl class="panel figures">
    <div><dt>Pembayaran terverifikasi</dt><dd>${v(m.payment_gross_idr, rp)}<small>${m.payment_success_time_unknown ? `${m.payment_success_time_unknown} pembayaran tanpa waktu pasti tidak dihitung` : partial ? 'Coba muat ulang' : 'Kotor, menurut waktu bayar'}</small></dd></div>
    <div><dt>Pesanan dibuat</dt><dd>${v(m.booking_created)}</dd></div><div><dt>Terkonfirmasi</dt><dd>${v(m.booking_confirmed)}</dd></div>
    <div><dt>Kursi terjual</dt><dd>${v(m.seats_sold)}<small>di ${m.schedules_departure} jadwal</small></dd></div><div><dt>Tiket terbit</dt><dd>${v(m.tickets_issued)}</dd></div><div><dt>Sudah check-in</dt><dd>${v(m.checkins)}</dd></div>
  </dl>
  <div class="cols"><div><section class="panel"><div class="panel-head"><h2 class="heading">Keberangkatan hari ini</h2><a class="btn btn-sm btn-plain" href="#jadwal">Buka papan</a></div>${rows}</section></div>
  <div><section class="panel todo"><div class="panel-head"><h2 class="heading">Perlu ditangani</h2></div>${todo.map(([h, i, t, b, d]) => `<a href="${h}">${icon(i, `tone-${t}`)}<div><b>${b}</b><span class="muted small">${d}</span></div>${icon('chev', 'sm chevron')}</a>`).join('')}</section>
  <section class="panel"><div class="panel-head"><h2 class="heading">Status pesanan dibuat</h2></div><dl class="bars">${Object.entries(m.breakdown).map(([k, n]) => `<div title="${S_BOOK[k][0]}: ${n}"><dt>${S_BOOK[k][0]}</dt><dd>${n.toLocaleString('id-ID')}</dd><i style="--v:${(n / max) * 100}%" aria-hidden="true"></i></div>`).join('')}</dl></section></div></div>`);
}

/* ---------- Jadwal ---------- */
const overlap = (f) => SCHEDULES.find((s) => s.fleet_id === f.fleet_id && s.id !== f.id && s.status !== 'CANCELLED' && f.departure_at < s.arrival_at && s.departure_at < f.arrival_at);
const lastBefore = (f) => SCHEDULES.filter((s) => s.fleet_id === f.fleet_id && s.status !== 'CANCELLED' && s.arrival_at <= f.departure_at).sort((a, b) => b.arrival_at - a.arrival_at)[0];
function bar(s, from, to, ghost) {
  const r = by(ROUTES, s.route_id); const cap = by(FLEETS, s.fleet_id).seats.length;
  const a = Math.max(s.departure_at, from); const b = Math.min(s.arrival_at, to);
  if (b <= a) { return ''; }
  const cls = ghost ? `ghost ${ghost === 'bad' ? 'bad' : ''}` : { DRAFT: 'draft', PUBLISHED: 'pub' }[s.status] || 'done';
  const short = r.route_code.slice(0, 7).replace('-', ' → ');
  const sub = ghost ? (ghost === 'bad' ? 'Bentrok' : 'Jadwal baru') : s.status === 'DRAFT' ? 'Draf' : s.sold === cap ? 'Penuh' : `${s.sold}/${cap}`;
  const pos = `left:calc(${((a - from) / (to - from)) * 100}% + 1px);width:calc(${((b - a) / (to - from)) * 100}% - 2px);--v:${(s.sold / cap) * 100}%`;
  const full = `${r.origin_city} ke ${r.destination_city}, berangkat ${dayDate(s.departure_at)} ${time(s.departure_at)}, tiba ${time(s.arrival_at)}, ${sub}`;
  const inner = `<b>${time(s.departure_at)}<span>${sub}</span></b><small>${short}</small>`;
  const cut = `${s.departure_at < from ? 'cut-l' : ''} ${s.arrival_at > to ? 'cut-r' : ''}`;
  return ghost ? `<div class="trip-bar ${cls} ${cut}" style="${pos}">${inner}</div>` : `<a class="trip-bar ${cls} ${cut}" style="${pos}" href="#jadwal/${s.id}" title="${full}" aria-label="${full}">${inner}</a>`;
}
// Form di samping mempersempit papan, jadi laptop menampilkan dua hari saja selama form terbuka.
const span = () => (ui.form && innerWidth < 1400 ? 2 : ui.span);
const showDeparture = () => { ui.offset = plusDays(DAY0, ui.form.departure_at) - (span() > 2 ? 1 : 0); };
function board() {
  const days = span();
  const from = DAY0 + ui.offset * 24 * HOUR; const to = from + days * 24 * HOUR; const pct = (ms) => ((ms - from) / (to - from)) * 100;
  const step = days > 3 ? 24 : 6;
  const grid = Array.from({ length: (days * 24) / step }, (_, i) => `<span class="grid-line ${(i * step) % 24 ? 'soft' : ''}" style="left:${((i * step) / (days * 24)) * 100}%"></span>`).join('');
  const lanes = FLEETS.filter((f) => f.status === 'ACTIVE').map((f) => {
    const list = SCHEDULES.filter((s) => s.fleet_id === f.id && s.status !== 'CANCELLED' && (ui.status === 'SEMUA' || s.status === ui.status));
    const g = ui.form && ui.form.fleet_id === f.id ? bar(ui.form, from, to, overlap(ui.form) ? 'bad' : 'ok') : '';
    return `<div class="lane"><div class="lane-name"><b>${f.name}</b><span class="muted small">${f.fleet_code}</span></div><div class="lane-track">${grid}${list.map((s) => bar(s, from, to)).join('')}${g}</div></div>`; }).join('');
  const now = NOW >= from && NOW < to ? `<div style="position:absolute;inset:62px 0 0 148px;pointer-events:none"><div class="now-line" style="left:${pct(NOW)}%"><span>${time(NOW)}</span></div></div>` : '';
  return `<section class="panel"><div class="board" tabindex="0" role="region" aria-label="Papan armada"><div class="board-in"><div class="board-days"><div></div><div>${Array.from({ length: days }, (_, i) => { const d = from + i * 24 * HOUR; const t = plusDays(NOW, d) === 0; return `<div class="day ${t ? 'today' : ''}" style="left:${(i / days) * 100}%">${dayDate(d)}<span>${t ? 'Hari ini' : '&nbsp;'}</span></div>`; }).join('')}</div></div>${lanes}${now}</div></div>
  <div class="legend"><span><i class="draft"></i>Draf, belum dijual</span><span><i class="pub"></i>Dijual, garis biru = kursi terisi</span><span><i class="done"></i>Sudah berangkat</span></div></section>`;
}
function scheduleTable() {
  const list = SCHEDULES.filter((s) => ui.status === 'SEMUA' || s.status === ui.status).sort((a, b) => a.departure_at - b.departure_at);
  return `<section class="panel"><table class="rows"><thead><tr><th>Berangkat</th><th>Rute</th><th>Armada</th><th>Terisi</th><th class="num">Harga</th><th>Status</th></tr></thead><tbody>${list.map((s) => { const r = by(ROUTES, s.route_id); const f = by(FLEETS, s.fleet_id); return `<tr data-go="jadwal/${s.id}"><td><a href="#jadwal/${s.id}" style="text-decoration:none;color:inherit"><b>${dayDate(s.departure_at)}, ${time(s.departure_at)}</b></a><small>tiba ${time(s.arrival_at)}${plusDays(s.departure_at, s.arrival_at) ? ' +1 hari' : ''}</small></td><td>${line(r)}</td><td class="hide-s">${f.name}<small>${f.fleet_code}</small></td><td class="hide-s">${s.sold} / ${f.seats.length}</td><td class="num"><b>${rp(s.unit_price)}</b></td><td class="st-cell">${badge(S_SCH[s.status])}</td></tr>`; }).join('')}</tbody></table>${foot()}</section>`;
}
const dateSel = (n, label, ms) => { const d0 = Math.min(dayStart(ms), dayStart(NOW)); return `<label class="fs"><span>${label}</span><select name="${n}">${Array.from({ length: 21 }, (_, i) => d0 + i * 24 * HOUR).map((d) => `<option value="${toInput(d)[0]}" ${dayStart(ms) === d ? 'selected' : ''}>${dayDate(d)}</option>`).join('')}</select></label>`; };
const timeSel = (n, ms) => `<label class="fs"><span>Jam (WIB)</span><select name="${n}">${Array.from({ length: 48 }, (_, i) => `${two(i >> 1)}:${i % 2 ? '30' : '00'}`).map((t) => `<option ${t === time(ms) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
const toInput = (ms) => { const d = wib(ms); return [`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`, time(ms)]; };
const fromInput = (d, t) => Date.parse(`${d}T${t}:00+07:00`);
function scheduleForm() {
  const f = ui.form;
  const clash = overlap(f); const prev = lastBefore(f); const r = by(ROUTES, f.route_id); const away = prev && by(ROUTES, prev.route_id).destination_city;
  const late = f.arrival_at <= f.departure_at;
  const opt = (list, id, label) => list.filter((x) => x.status === 'ACTIVE').map((x) => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${label(x)}</option>`).join('');
  return `<form class="panel side-form" data-form="schedule"><div class="title-row"><h2 class="heading">Jadwal baru</h2><button type="button" class="icon-btn" data-act="close-form" aria-label="Tutup">${icon('close')}</button></div>
  <div class="form"><label class="fs"><span>Armada</span><select name="fleet_id">${opt(FLEETS, f.fleet_id, (x) => `${x.name}, ${x.seats.length} kursi`)}</select></label>
  <label class="fs"><span>Rute</span><select name="route_id">${opt(ROUTES, f.route_id, (x) => `${x.origin_city} ke ${x.destination_city} (${x.boarding_point})`)}</select></label>
  <div class="two">${dateSel('d1', 'Berangkat', f.departure_at)}${timeSel('t1', f.departure_at)}</div>
  <div class="two">${dateSel('d2', 'Tiba', f.arrival_at)}${timeSel('t2', f.arrival_at)}</div>
  <label class="fs"><span>Harga per kursi (Rp)</span><input inputmode="numeric" name="price" value="${f.unit_price.toLocaleString('id-ID')}"></label>
  ${late ? `<p class="alert tone-bg-bad">${icon('alert')}<span>Waktu tiba harus setelah waktu berangkat.</span></p>` : clash ? `<p class="alert tone-bg-bad">${icon('alert')}<span>Bentrok dengan jadwal ${dayDate(clash.departure_at)} ${time(clash.departure_at)} sampai ${time(clash.arrival_at)}. Pilih armada atau jam lain.</span></p>`
    : away && away !== r.origin_city ? `<p class="alert tone-bg-wait">${icon('alert')}<span>Armada ini terakhir tiba di ${away}, sedangkan jadwal berangkat dari ${r.origin_city}.</span></p>`
    : `<p class="hint">${icon('check', 'tone-ok')}<span>Armada kosong pada jam ini${away ? ` dan sudah berada di ${away}` : ''}.</span></p>`}
  <button class="btn btn-block btn-primary" ${clash || late ? 'disabled' : ''}>Simpan sebagai draf</button><p class="muted small" style="text-align:center">Draf belum terlihat oleh pelanggan sampai diterbitkan.</p></div></form>`;
}
function jadwal() {
  const from = DAY0 + ui.offset * 24 * HOUR;
  const nav = ui.tampil === 'papan' ? `<div class="stepper-btns"><button class="icon-btn" data-act="prev" aria-label="Geser ke hari sebelumnya">${icon('prev')}</button><span>${date(from)} sampai ${date(from + (span() - 1) * 24 * HOUR)}</span><button class="icon-btn" data-act="next" aria-label="Geser ke hari berikutnya">${icon('chev')}</button><button class="btn btn-sm btn-plain" data-act="today">Hari ini</button></div>` : '';
  return shell('jadwal', `${head('Jadwal', 'Perjalanan', ui.form ? '' : `<button class="btn btn-primary" data-act="new">${icon('plus')}Buat Jadwal</button>`)}
  <div class="toolbar">${seg('tampil', [['papan', 'Papan'], ['daftar', 'Daftar']], ui.tampil, 'Tampilan')}${nav}<div class="end" style="display:flex;gap:12px">${ui.tampil === 'papan' ? `<select class="field-select" data-sel="span" aria-label="Rentang"><option value="3" ${ui.span === 3 ? 'selected' : ''}>3 hari</option><option value="7" ${ui.span === 7 ? 'selected' : ''}>7 hari</option></select>` : ''}<select class="field-select" data-sel="status" aria-label="Status jadwal"><option value="SEMUA">Semua status</option>${Object.entries(S_SCH).map(([k, [l]]) => `<option value="${k}" ${ui.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
  <div class="board-wrap ${ui.form ? 'with-form' : ''}">${ui.tampil === 'papan' ? board() : scheduleTable()}${ui.form ? scheduleForm() : ''}</div>`);
}
const colsOf = (f) => (f.vehicle_type === 'BUS' ? ['D', 'C', null, 'B', 'A'] : ['C', null, 'B', 'A']);
function coach(f, has, cls, tag = 'span') {
  const rows = Math.max(...f.seats.map((l) => parseInt(l, 10)), f.rows || 0); const cols = colsOf(f);
  return `<div class="seat-plan-lie" tabindex="0" role="region" aria-label="Denah kursi, depan di kiri"><div class="coach" style="grid-template-rows:repeat(${cols.length},auto)">${icon('wheel')}${Array.from({ length: rows }, (_, r) => cols.map((c) => (c === null ? `<span class="st gap">${r + 1}</span>` : has(`${r + 1}${c}`) ? `<${tag} class="st ${cls(`${r + 1}${c}`)}" ${tag === 'button' ? `type="button" data-seat="${r + 1}${c}"` : ''}>${r + 1}${c}</${tag}>` : '<span></span>')).join('')).join('')}</div></div>`;
}
function jadwalDetail(id) {
  const s = by(SCHEDULES, id); const r = by(ROUTES, s.route_id); const f = by(FLEETS, s.fleet_id); const cap = f.seats.length; const draft = s.status === 'DRAFT'; const canAssign = draft || s.status === 'PUBLISHED';
  const sold = new Set([...f.seats].sort((a, b) => ((a.charCodeAt(0) * 7 + a.charCodeAt(a.length - 1) * 13) % 17) - ((b.charCodeAt(0) * 7 + b.charCodeAt(b.length - 1) * 13) % 17)).slice(0, s.sold));
  const orders = BOOKINGS.filter((b) => b.schedule_id === id);
  const dur = (s.arrival_at - s.departure_at) / HOUR; const nd = plusDays(s.departure_at, s.arrival_at);
  const status = draft ? `<ul class="checks"><li>${icon('check')}<span>Armada dan rute aktif</span></li><li>${icon('check')}<span>${cap} kursi lengkap</span></li><li>${icon('check')}<span>Tidak bentrok dengan jadwal lain</span></li><li>${icon('check')}<span>Lebih dari 15 menit sebelum berangkat</span></li></ul><button class="btn btn-block btn-primary" style="margin-top:18px" data-act="publish:${id}">Terbitkan Jadwal</button><button class="btn btn-block btn-plain btn-danger-text" style="margin-top:4px" data-act="cancel:${id}">Batalkan draf</button>`
    : s.status === 'CANCELLED' ? '<p class="muted">Jadwal ini dibatalkan saat masih draf dan tidak dapat dibuka kembali.</p>'
    : `<p class="hint">${icon('lock')}<span>${s.status === 'PUBLISHED' ? 'Rute, armada, waktu, dan harga terkunci karena jadwal sudah dijual. Jadwal yang sudah terbit belum dapat dibatalkan dari sistem.' : 'Perjalanan sudah berangkat. Data hanya dapat dilihat.'}</span></p>`;
  const ops = s.operators.map((o) => by(OPERATORS, o)); const free = OPERATORS.filter((o) => o.status === 'ACTIVE' && !s.operators.includes(o.id));
  return shell('jadwal', `<a class="back" href="#jadwal">${icon('back', 'sm')}Jadwal</a>${head(`${r.origin_city} ke`, r.destination_city, badge(S_SCH[s.status]) + (draft ? `<button class="btn btn-secondary" data-act="edit:${id}">${icon('edit')}Ubah Draf</button>` : ''))}
  <div class="cols"><div><section class="panel"><div class="trip-hero"><div><strong>${time(s.departure_at)}</strong>${dayDate(s.departure_at)}<br><span class="muted">${r.boarding_point}</span></div><div class="mid"><i aria-hidden="true"></i>${dur} jam</div><div><strong>${time(s.arrival_at)}</strong>${dayDate(s.arrival_at)}<br><span class="muted">${r.dropping_point}</span></div></div>
  <dl class="facts"><div><dt>Armada</dt><dd>${f.name}</dd></div><div><dt>Harga per kursi</dt><dd>${rp(s.unit_price)}</dd></div><div><dt>Kursi terisi</dt><dd>${s.sold} dari ${cap}</dd></div><div><dt>Diterbitkan</dt><dd>${draft ? 'Belum' : date(s.departure_at - 9 * 24 * HOUR)}</dd></div></dl></section>
  ${canAssign ? `<section class="panel"><div class="panel-head wrap"><h2 class="heading">Denah kursi</h2><span class="muted small" style="padding-right:10px">${draft ? 'Semua kursi kosong' : `${cap - s.sold} kosong. Biru = terjual atau sedang ditahan`}</span></div>${coach(f, (l) => f.seats.includes(l), (l) => (sold.has(l) ? 'taken' : ''))}</section>` : ''}
  <section class="panel"><div class="panel-head"><h2 class="heading">Pesanan pada jadwal ini</h2></div>${orders.length ? bookingTable(orders) : `<p class="pad muted">${draft ? 'Pesanan masuk setelah jadwal diterbitkan.' : 'Belum ada pesanan pada halaman data ini.'}</p>`}</section></div>
  <div><section class="panel"><div class="panel-head"><h2 class="heading">${draft ? 'Siap diterbitkan' : 'Status'}</h2></div><div class="pad">${status}</div></section>
  <section class="panel"><div class="panel-head"><h2 class="heading">Petugas bertugas</h2></div><div class="pad"><ul class="people">${ops.map((o) => `<li><span class="avatar">${o.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span><div><b>${o.full_name}</b></div>${canAssign ? `<button class="icon-btn" data-act="unassign:${id}:${o.id}" aria-label="Lepas ${o.full_name}" title="Lepas">${icon('close')}</button>` : ''}</li>`).join('') || '<li class="muted">Belum ada petugas. Tanpa petugas, tiket tidak dapat dipindai saat naik.</li>'}</ul>${canAssign && free.length ? `<select class="field-select" style="width:100%;margin-top:12px" data-assign="${id}" aria-label="Tambah petugas"><option value="">Tambah petugas</option>${free.map((o) => `<option value="${o.id}">${o.full_name}</option>`).join('')}</select>` : ''}</div></section></div></div>`);
}

/* ---------- Pesanan ---------- */
function bookingTable(list) {
  return `<table class="rows"><thead><tr><th>Kode</th><th>Perjalanan</th><th>Kursi</th><th>Dibuat</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${list.map((b) => { const s = by(SCHEDULES, b.schedule_id); const r = by(ROUTES, s.route_id); return `<tr data-go="pesanan/${b.id}"><td><a href="#pesanan/${b.id}" style="text-decoration:none;color:inherit"><b>${code(b.id)}</b></a></td><td>${r.origin_city} ke ${r.destination_city}<small>${dayDate(s.departure_at)}, ${time(s.departure_at)}</small></td><td class="hide-s">${b.seats.length}</td><td class="hide-s">${time(b.created_at)}<small>${date(b.created_at)}</small></td><td class="num"><b>${rp(s.unit_price * b.seats.length)}</b></td><td class="st-cell">${badge(S_BOOK[b.status])}</td></tr>`; }).join('')}</tbody></table>`;
}
function pesanan(id) {
  const list = BOOKINGS.filter((b) => ui.pesanan === 'SEMUA' || b.status === ui.pesanan);
  const page = shell('pesanan', `${head('Pesanan', 'Pelanggan', `<select class="field-select" aria-label="Tanggal dibuat"><option>Dibuat hari ini</option><option>7 hari terakhir</option><option>30 hari terakhir</option><option>Pilih tanggal</option></select>`)}
  <div class="toolbar">${chips('pesanan', [['SEMUA', 'Semua'], ['PENDING_PAYMENT', 'Menunggu bayar'], ['CONFIRMED', 'Terkonfirmasi'], ['PAYMENT_EXCEPTION', 'Bermasalah'], ['EXPIRED', 'Kedaluwarsa'], ['CANCELLED', 'Dibatalkan'], ['FAILED', 'Gagal dibuat']], ui.pesanan, 'Status pesanan')}</div>
  <section class="panel">${list.length ? bookingTable(list) + foot() : empty('Tidak ada pesanan', 'Tidak ada pesanan dengan status ini pada tanggal yang dipilih.', '<button class="btn btn-secondary" data-set="pesanan:SEMUA">Tampilkan semua status</button>')}</section>`);
  return [page, id ? bookingDrawer(by(BOOKINGS, id)) : ''];
}
function drawer(title, sub, close, body) { return `<div class="drawer-scrim" data-close="${close}"></div><div class="drawer" role="dialog" aria-modal="true" aria-label="${title}" tabindex="-1"><div class="drawer-head"><div><h2 class="heading">${title}</h2>${sub}</div><button class="icon-btn" data-close="${close}" aria-label="Tutup">${icon('close')}</button></div><div class="drawer-body">${body}</div></div>`; }
function bookingDrawer(b) {
  const s = by(SCHEDULES, b.schedule_id); const r = by(ROUTES, s.route_id); const p = PAYMENTS.find((x) => x.booking_id === b.id); const c = CASES.find((x) => x.booking_id === b.id); const ok = b.status === 'CONFIRMED';
  const trail = [['Pesanan dibuat', b.created_at], ['Kursi ditahan', b.created_at + 1000], ...(p.paid_at ? [['Pembayaran terverifikasi', p.paid_at, !ok]] : []), ...(ok ? [['Pesanan terkonfirmasi', p.paid_at + 2000], [`${b.seats.length} e-ticket terbit`, p.paid_at + 5000]] : []), ...(b.status === 'EXPIRED' ? [['Batas bayar habis, kursi dilepas', b.created_at + 15.5 * 60000, true]] : []), ...(b.status === 'CANCELLED' ? [['Dibatalkan pelanggan, kursi dilepas', b.created_at + 6 * 60000, true]] : [])];
  return drawer(code(b.id), badge(S_BOOK[b.status]), 'pesanan', `${c ? `<a class="alert tone-bg-bad" style="text-decoration:none" href="#pembayaran/kasus/${c.id}">${icon('alert')}<span>${REASON[c.reason][1]} <u>Lihat kasus</u></span></a>` : ''}
  <section><h3 class="heading">Perjalanan</h3><dl class="dl"><div><dt>Rute</dt><dd>${r.origin_city} ke ${r.destination_city}</dd></div><div><dt>Berangkat</dt><dd>${dayDate(s.departure_at)}, ${time(s.departure_at)} WIB</dd></div><div><dt>Armada</dt><dd><a href="#jadwal/${s.id}">${by(FLEETS, s.fleet_id).name}</a></dd></div></dl></section>
  <section><h3 class="heading">Penumpang</h3><ul class="people">${b.seats.map((l, i) => `<li><span class="st ${ok ? 'taken' : ''}">${l}</span><div><b>Penumpang ${'ABCD'[i]}</b><span class="muted small" style="display:block">${ok ? `TKT-${b.id.toUpperCase()}${i + 1}` : b.status === 'PENDING_PAYMENT' ? 'Tiket terbit setelah lunas' : 'Tiket tidak terbit'}</span></div>${ok ? badge(['Belum naik', 'off']) : ''}</li>`).join('')}</ul></section>
  <section><h3 class="heading">Pembayaran</h3><dl class="dl"><div><dt>Total</dt><dd>${rp(p.amount)}</dd></div><div><dt>Status</dt><dd>${badge(S_PAY[p.status])}</dd></div></dl></section>
  <section><h3 class="heading" style="margin-bottom:12px">Riwayat</h3><ol class="trail">${trail.map(([t, m, bad]) => `<li class="${bad ? 'bad' : ''}">${t}<time>${time(m)}</time></li>`).join('')}</ol></section>
  <p class="muted small">ID pelanggan ${b.customer_id}. Kontak pelanggan tidak ditampilkan kepada admin.</p>`);
}

/* ---------- Pembayaran ---------- */
function pembayaran(sub, id) {
  if (sub === 'kasus') { ui.bayar = 'kasus'; }
  const tx = `<table class="rows"><thead><tr><th>Referensi</th><th>Pesanan</th><th>Dibuat</th><th>Dibayar</th><th class="num">Nominal</th><th>Status</th></tr></thead><tbody>${PAYMENTS.map((p) => `<tr data-go="pembayaran/transaksi/${p.booking_id}"><td><a href="#pembayaran/transaksi/${p.booking_id}" style="text-decoration:none;color:inherit"><b>${p.provider_order_id}</b></a></td><td class="hide-s">${code(p.booking_id)}</td><td class="hide-s">${time(p.created_at)}</td><td class="hide-s">${p.paid_at ? time(p.paid_at) : '<span class="muted">Belum</span>'}</td><td class="num"><b>${rp(p.amount)}</b></td><td class="st-cell">${badge(S_PAY[p.status])}</td></tr>`).join('')}</tbody></table>${foot()}`;
  const cs = `<table class="rows"><thead><tr><th>Masalah</th><th>Pesanan</th><th>Terdeteksi</th><th class="num">Nominal</th><th>Status</th></tr></thead><tbody>${CASES.map((c) => `<tr data-go="pembayaran/kasus/${c.id}"><td><a href="#pembayaran/kasus/${c.id}" style="text-decoration:none;color:inherit"><b>${REASON[c.reason][0]}</b></a></td><td class="hide-s">${code(c.booking_id)}</td><td class="hide-s">${dayDate(c.detected_at)}, ${time(c.detected_at)}</td><td class="num"><b>${rp(c.amount)}</b></td><td class="st-cell">${badge(S_CASE[c.status])}</td></tr>`).join('')}</tbody></table>${foot()}`;
  const page = shell('pembayaran', `${head('Pembayaran', ui.bayar === 'kasus' ? 'Bermasalah' : 'Pelanggan', `<select class="field-select" aria-label="Tanggal"><option>Hari ini</option><option selected>7 hari terakhir</option><option>30 hari terakhir</option></select>`)}
  <div class="toolbar">${seg('bayar', [['transaksi', 'Transaksi'], ['kasus', `Kasus (${openCases()})`]], ui.bayar, 'Jenis data')}</div><section class="panel">${ui.bayar === 'kasus' ? cs : tx}</section>`);
  let d = '';
  if (id && sub === 'kasus') { const c = by(CASES, id); const b = by(BOOKINGS, c.booking_id); d = drawer(REASON[c.reason][0], badge(S_CASE[c.status]), 'pembayaran', `<div><p class="big">${rp(c.amount)}</p><p class="muted" style="margin-top:6px">${REASON[c.reason][1]}</p></div><dl class="dl"><div><dt>Pesanan</dt><dd>${b ? `<a href="#pesanan/${b.id}">${code(b.id)}</a>` : code(c.booking_id)}</dd></div><div><dt>Terdeteksi</dt><dd>${dayDate(c.detected_at)}, ${time(c.detected_at)} WIB</dd></div></dl><p class="alert tone-bg-info">${icon('info')}<span>Halaman ini hanya untuk melihat. Pengembalian dana diselesaikan di luar aplikasi, dan kasus belum dapat ditutup dari sini.</span></p>`); }
  if (id && sub === 'transaksi') { const p = PAYMENTS.find((x) => x.booking_id === id); d = drawer(p.provider_order_id, badge(S_PAY[p.status]), 'pembayaran', `<p class="big">${rp(p.amount)}</p><dl class="dl"><div><dt>Pesanan</dt><dd><a href="#pesanan/${id}">${code(id)}</a></dd></div><div><dt>Dibuat</dt><dd>${time(p.created_at)} WIB</dd></div><div><dt>Batas bayar</dt><dd>${time(p.booking_expires_at)} WIB</dd></div><div><dt>Dibayar</dt><dd>${p.paid_at ? `${time(p.paid_at)} WIB` : 'Belum'}</dd></div><div><dt>Status di Midtrans</dt><dd>${p.provider_status || 'Tidak ada'}</dd></div><div><dt>ID transaksi Midtrans</dt><dd>${p.provider_transaction_id || 'Tidak ada'}</dd></div></dl>`); }
  return [page, d];
}

/* ---------- Laporan ---------- */
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const NOW_MONTH = wib(NOW).getUTCMonth(); const NOW_YEAR = wib(NOW).getUTCFullYear();
const dayIndex = (y, m, d = 1) => Math.round((Date.UTC(y, m, d) - 7 * HOUR - YEAR_START) / (24 * HOUR));
const num = (n) => n.toLocaleString('id-ID');
const short = (n) => (n >= 1e9 ? `Rp${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M` : `Rp${Math.round(n / 1e6).toLocaleString('id-ID')} jt`);
function reportData() {
  const year = ui.jenis === 'tahunan'; const y = ui.tahun; const m = ui.bulan;
  const [a, b] = year ? [dayIndex(y, 0), dayIndex(y + 1, 0)] : [dayIndex(y, m), dayIndex(y, m + 1)];
  const end = Math.min(b, TODAY_INDEX + 1); const running = end < b;
  // Periode berjalan dibandingkan dengan jumlah hari yang sama pada periode sebelumnya, bukan dengan periode penuh.
  const p0 = year ? dayIndex(y - 1, 0) : dayIndex(y, m - 1); const p1 = running ? Math.min(a, p0 + end - a) : a; const prev = metricsBetween(p0, p1);
  const bars = year ? MONTHS.map((l, i) => ({ label: l, name: `${MONTHS_LONG[i]} ${y}`, a: dayIndex(y, i), b: Math.min(dayIndex(y, i + 1), end) })) : Array.from({ length: b - a }, (_, i) => ({ label: String(i + 1), name: `${i + 1} ${MONTHS[m]}`, a: a + i, b: Math.min(a + i + 1, end) }));
  const rows = year ? bars : Array.from({ length: Math.ceil((b - a) / 7) }, (_, i) => { const from = i * 7; const to = Math.min(b - a, from + 7); return { name: `${from + 1}${to > from + 1 ? `–${to}` : ''} ${MONTHS[m]}`, a: a + from, b: Math.min(a + to, end) }; });
  const fill = (list) => list.map((x) => ({ ...x, future: x.a >= end, data: metricsBetween(x.a, x.b) }));
  return { year, running, title: year ? `Tahun ${y}` : `${MONTHS_LONG[m]} ${y}`, prevTitle: year ? String(y - 1) : `${running ? `1–${p1 - p0} ` : ''}${MONTHS[(m + 11) % 12]} ${m ? y : y - 1}`, file: `laporan-${ui.jenis}-${y}${year ? '' : `-${two(m + 1)}`}`, total: metricsBetween(a, end), prev, bars: fill(bars), rows: fill(rows) };
}
function group(trips, key) {
  const map = new Map(); for (const t of trips) { const g = map.get(t[key]) || { id: t[key], trips: 0, capacity: 0, filled: 0, value: 0 }; g.trips += 1; g.capacity += t.capacity; g.filled += t.filled; g.value += t.value; map.set(t[key], g); }
  return [...map.values()].sort((a, b) => b.value - a.value);
}
function reportChart(d) {
  const values = d.bars.map((x) => x.data.payment_gross_idr); const top = Math.max(...values); const step = [5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9].find((x) => top / x <= 4) || 1e9; const max = Math.ceil(top / step) * step || step;
  return `<div class="rp-chart" role="img" aria-label="Grafik pembayaran terverifikasi. Tertinggi ${d.bars[values.indexOf(top)].name}, ${rp(top)}."><div class="rp-plot">${Array.from({ length: max / step + 1 }, (_, i) => `<span class="rp-grid" style="bottom:${((i * step) / max) * 100}%"><em>${i ? short(i * step) : '0'}</em></span>`).join('')}<div class="rp-bars">${d.bars.map((x, i) => `<div title="${x.future ? `${x.name}: belum berjalan` : `${x.name}: ${rp(values[i])}`}"><i style="height:${(values[i] / max) * 100}%">${values[i] === top && !d.year ? `<b>${short(top)}</b>` : d.year && !x.future ? `<b>${short(values[i]).replace(' jt', '').replace('Rp', '')}</b>` : ''}</i></div>`).join('')}</div></div><div class="rp-axis">${d.bars.map((x, i) => `<span>${d.year || i === 0 || (i + 1) % 5 === 0 ? x.label : ''}</span>`).join('')}</div></div>`;
}
function reportSheets(d) {
  const t = d.total; const has = d.prev.booking_created > 0;
  const diff = (k) => { if (!has || !d.prev[k]) { return '–'; } const x = ((t[k] - d.prev[k]) / d.prev[k]) * 100; return `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`; };
  const line2 = (label, k, f = num) => `<tr><th scope="row">${label}</th><td>${f(t[k])}</td>${has ? `<td>${f(d.prev[k])}</td><td>${diff(k)}</td>` : ''}</tr>`;
  const perf = (list, name) => `<tbody>${list.map((g) => `<tr><th scope="row">${name(g.id)}</th><td>${num(g.trips)}</td><td>${num(g.filled)}</td><td>${num(g.capacity)}</td><td>${Math.round((g.filled / g.capacity) * 100)}%</td><td>${rp(g.value)}</td></tr>`).join('')}</tbody><tfoot>${(() => { const s = (k) => list.reduce((n, g) => n + g[k], 0); return `<tr><th scope="row">Jumlah</th><td>${num(s('trips'))}</td><td>${num(s('filled'))}</td><td>${num(s('capacity'))}</td><td>${s('capacity') ? Math.round((s('filled') / s('capacity')) * 100) : 0}%</td><td>${rp(s('value'))}</td></tr>`; })()}</tfoot>`;
  const perfHead = (h) => `<thead><tr><th scope="col">${h}</th><th scope="col">Berangkat</th><th scope="col">Terisi</th><th scope="col">Kapasitas</th><th scope="col">Okupansi</th><th scope="col">Nilai kursi</th></tr></thead>`;
  const foot2 = (n) => `<footer><span>NusaTrans, laporan ${ui.jenis} ${d.title.replace('Tahun ', '')} (contoh, data simulasi)</span><span>Halaman ${n} dari 2</span></footer>`;
  const made = `${wib(NOW).getUTCDate()} ${MONTHS_LONG[NOW_MONTH]} ${NOW_YEAR}, ${time(NOW)} WIB`;
  return `<article class="sheet ${d.year ? 'tight' : ''}" aria-label="Halaman 1"><header><span class="brand">Nusa<span>Trans</span></span><p>Dibuat ${made}<br>oleh Admin Demo</p></header>
  <h2>Laporan ${ui.jenis} operasional<b>${d.title}</b></h2>${d.running ? `<p class="rp-note">Periode masih berjalan. Angka dihitung sampai ${date(NOW)} ${NOW_YEAR} pukul ${time(NOW)} WIB dan masih akan berubah.</p>` : ''}
  <div class="rp-lead"><div><span>Pembayaran terverifikasi</span><strong>${rp(t.payment_gross_idr)}</strong><small>${has ? `${diff('payment_gross_idr')} dibanding ${d.prevTitle}` : `Belum ada data ${d.prevTitle} untuk dibandingkan`}</small></div>
  <table><thead><tr><th scope="col">Ringkasan</th><th scope="col">${d.year ? ui.tahun : `${d.running ? `1–${wib(NOW).getUTCDate()} ` : ''}${MONTHS[ui.bulan]}`}</th>${has ? `<th scope="col">${d.prevTitle.replace(/ \d{4}$/, '')}</th><th scope="col">Selisih</th>` : ''}</tr></thead><tbody>${line2('Pesanan dibuat', 'booking_created')}${line2('Pesanan terkonfirmasi', 'booking_confirmed')}${line2('Kursi terjual', 'seats_sold')}${line2('Tiket terbit', 'tickets_issued')}${line2('Penumpang check-in', 'checkins')}</tbody></table></div>
  <h3>Pembayaran per ${d.year ? 'bulan<small> (juta rupiah)</small>' : 'hari'}</h3>${reportChart(d)}
  <h3>Rincian per ${d.year ? 'bulan' : 'minggu'}</h3><table class="rp-full"><thead><tr><th scope="col">${d.year ? 'Bulan' : 'Tanggal'}</th><th scope="col">Pesanan</th><th scope="col">Terkonfirmasi</th><th scope="col">Kursi terjual</th><th scope="col">Tiket</th><th scope="col">Check-in</th><th scope="col">Pembayaran</th></tr></thead><tbody>${d.rows.map((x) => `<tr class="${x.future ? 'future' : ''}"><th scope="row">${d.year ? x.name.split(' ')[0] : x.name}</th>${['booking_created', 'booking_confirmed', 'seats_sold', 'tickets_issued', 'checkins'].map((k) => `<td>${x.future ? '–' : num(x.data[k])}</td>`).join('')}<td>${x.future ? '–' : rp(x.data.payment_gross_idr)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">Jumlah</th>${['booking_created', 'booking_confirmed', 'seats_sold', 'tickets_issued', 'checkins'].map((k) => `<td>${num(t[k])}</td>`).join('')}<td>${rp(t.payment_gross_idr)}</td></tr></tfoot></table>${foot2(1)}</article>
  <article class="sheet" aria-label="Halaman 2"><h3>Kinerja rute</h3><table class="rp-full">${perfHead('Rute')}${perf(group(t.trips, 'route_id'), (id) => { const x = by(ROUTES, id); return `${x.origin_city} ke ${x.destination_city}<small>${x.route_code}</small>`; })}</table>
  <h3>Kinerja armada</h3><table class="rp-full">${perfHead('Armada')}${perf(group(t.trips, 'fleet_id'), (id) => { const x = by(FLEETS, id); return `${x.name}<small>${x.fleet_code}</small>`; })}</table>
  <div class="rp-two"><div><h3>Hasil pesanan dibuat</h3><table><tbody>${STATUS_KEYS.filter((k) => t.breakdown[k]).map((k) => `<tr><th scope="row">${S_BOOK[k][0]}</th><td>${num(t.breakdown[k])}</td><td>${t.breakdown[k] / t.booking_created < 0.001 ? '&lt;0,1' : ((t.breakdown[k] / t.booking_created) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</td></tr>`).join('')}</tbody></table></div>
  <div><h3>Kasus pembayaran</h3><table><tbody><tr><th scope="row">Baru pada periode ini</th><td>${t.payment_cases_new}</td></tr><tr><th scope="row">Masih terbuka saat laporan dibuat</th><td>2</td></tr></tbody></table></div></div>
  <h3>Cara membaca</h3><ul class="rp-read"><li>Pembayaran adalah nilai kotor menurut waktu bayar, termasuk dana pada pesanan bermasalah. Ini bukan pendapatan bersih.</li><li>Pesanan dihitung menurut waktu dibuat, kursi terjual dan kinerja menurut waktu berangkat. Karena itu nilai kursi tidak harus sama dengan pembayaran.</li><li>Kinerja rute dan armada hanya menghitung perjalanan yang sudah berangkat. Nilai kursi adalah kursi terisi dikali harga jadwal.</li><li>Seluruh waktu memakai WIB. Laporan ini tidak memuat data pribadi pelanggan.</li></ul>${foot2(2)}</article>`;
}
function laporan(q) {
  const d = reportData(); const partial = q.get('contoh') === 'sebagian'; const none = !d.total.booking_created && !d.total.trips.length;
  const picker = d.year ? `<p class="muted small">Januari sampai Desember ${ui.tahun}${d.running ? ', masih berjalan' : ''}</p>` : `<div class="months" role="group" aria-label="Bulan">${MONTHS.map((m, i) => { const off = ui.tahun === NOW_YEAR && i > NOW_MONTH; return `<button type="button" class="${i === ui.bulan ? 'on' : ''}" aria-pressed="${i === ui.bulan}" aria-label="${MONTHS_LONG[i]} ${ui.tahun}" ${off ? 'disabled' : ''} data-act="month:${i}">${m}</button>`; }).join('')}</div>`;
  return shell('laporan', `${head('Laporan', 'Operasional')}
  <div class="report-cols"><section class="panel report-side"><h2 class="heading">Periode</h2>${seg('jenis', [['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']], ui.jenis, 'Jenis laporan')}
  <div class="year-step"><button class="icon-btn" data-act="year:-1" aria-label="Tahun sebelumnya" ${ui.tahun <= 2025 ? 'disabled' : ''}>${icon('prev')}</button><b>${ui.tahun}</b><button class="icon-btn" data-act="year:1" aria-label="Tahun berikutnya" ${ui.tahun >= NOW_YEAR ? 'disabled' : ''}>${icon('chev')}</button></div>${picker}
  ${partial ? `<p class="alert tone-bg-wait">${icon('alert')}<span>Data pembayaran belum dapat dimuat. PDF tersedia setelah semua data lengkap.</span></p><button class="btn btn-block btn-secondary" data-go-hash="laporan">${icon('refresh')}Muat Ulang</button>` : ''}
  <button class="btn btn-block btn-primary" data-act="pdf" ${partial || none ? 'disabled' : ''}>${icon('download')}Simpan PDF</button>${partial || none ? '' : `<p class="muted small">2 halaman A4<br>${d.file}.pdf</p>`}</section>
  ${partial ? `<section class="panel">${empty('Laporan belum lengkap', 'Satu sumber data tidak merespons. Laporan tidak ditampilkan agar angkanya tidak menyesatkan.')}</section>` : none ? `<section class="panel">${empty(`Belum ada data ${d.title.replace('Tahun', 'tahun')}`, 'Tidak ada pesanan atau perjalanan pada periode ini. Pilih periode lain.')}</section>` : `<div class="paper" tabindex="0" role="region" aria-label="Pratinjau laporan ${d.title}"><div class="paper-in">${reportSheets(d)}</div></div>`}</div>`);
}
// Kertas digambar pada ukuran A4 sebenarnya, lalu diperkecil agar muat. PDF memakai ukuran aslinya.
function fitPaper() { const p = $('.paper'); if (p) { $('.paper-in').style.zoom = Math.min(1, p.clientWidth / 794); } }

/* ---------- Armada, rute, petugas ---------- */
function armada(id = 'f1') {
  const f = by(FLEETS, id);
  if (!ui.layout || ui.layout.id !== id) { ui.layout = { id, seats: new Set(f.seats), rows: Math.max(...f.seats.map((l) => parseInt(l, 10))) }; }
  const L = ui.layout; const cols = colsOf(f).filter(Boolean); const dirty = [...L.seats].sort().join() !== [...f.seats].sort().join();
  return shell('armada', `${head('Armada', 'Perusahaan', `<button class="btn btn-primary" data-act="fleet-new">${icon('plus')}Tambah Armada</button>`)}
  <div class="fleet-cols"><section class="panel fleet-list">${FLEETS.map((x) => `<a class="fleet-item ${x.id === id ? 'on' : ''}" href="#armada/${x.id}" ${x.id === id ? 'aria-current="true"' : ''}>${icon(x.vehicle_type === 'BUS' ? 'bus' : 'van')}<div><b>${x.name}</b><span class="muted small">${x.fleet_code}, ${x.seats.length} kursi</span></div>${x.status === 'INACTIVE' ? badge(['Nonaktif', 'off']) : ''}</a>`).join('')}</section>
  <section class="panel"><div class="panel-head"><h2 class="heading">${f.name}</h2><button class="btn btn-sm btn-plain ${f.status === 'ACTIVE' ? 'btn-danger-text' : ''}" data-act="fleet-toggle:${id}">${f.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}</button></div><div class="editor"><div class="editor-grid"><label class="fs"><span>Nama</span><input value="${f.name}"></label><label class="fs"><span>Kode (tetap)</span><input readonly value="${f.fleet_code}"></label><label class="fs"><span>Jenis (tetap)</span><input readonly value="${f.vehicle_type === 'BUS' ? 'Bus, 2 dan 2' : 'Travel, 1 dan 2'}"></label></div>
  <div class="title-row wrap" style="margin:22px 0 8px"><div><h3 class="heading">Denah kursi</h3><p class="muted small">Klik kursi untuk menghapus atau mengembalikannya.</p></div><div class="counter"><span class="muted">Baris</span><button class="icon-btn" data-act="row:-1" aria-label="Kurangi baris">${icon('minus')}</button><output>${L.rows}</output><button class="icon-btn" data-act="row:1" aria-label="Tambah baris">${icon('plus')}</button></div></div></div>
  ${coach({ ...f, seats: [...L.seats], rows: L.rows }, (l) => cols.includes(l.slice(-1)), (l) => (L.seats.has(l) ? '' : 'removed'), 'button')}
  <div class="editor"><div class="save-row" style="margin-top:0"><div><b>${L.seats.size} kursi</b><p class="muted small">Jadwal yang sudah dibuat tetap memakai denah lama.</p></div><button class="btn btn-primary" data-act="fleet-save" ${dirty ? '' : 'disabled'}>Simpan Denah</button></div></div></section></div>`);
}
function rute() {
  return shell('rute', `${head('Rute', 'Perjalanan', `<button class="btn btn-primary" data-act="route-new">${icon('plus')}Tambah Rute</button>`)}
  <section class="panel"><table class="rows"><thead><tr><th>Rute</th><th>Titik naik</th><th>Titik turun</th><th class="hide-m">Kode</th><th>Status</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>${ROUTES.map((r) => `<tr class="${r.status === 'INACTIVE' ? 'off' : ''}"><td>${line(r)}</td><td>${r.boarding_point}</td><td class="hide-s">${r.dropping_point}</td><td class="hide-s hide-m muted">${r.route_code}</td><td class="st-cell">${badge(r.status === 'ACTIVE' ? ['Aktif', 'ok'] : ['Nonaktif', 'off'])}</td><td class="act"><button class="btn btn-sm btn-plain" data-act="route-edit:${r.id}">Ubah</button></td></tr>`).join('')}</tbody></table>${foot()}</section>`);
}
function petugas() {
  return shell('petugas', `${head('Petugas', 'Keberangkatan', `<button class="btn btn-primary" data-act="op-new">${icon('plus')}Tambah Petugas</button>`)}
  <section class="panel"><table class="rows"><thead><tr><th>Nama</th><th>Telepon</th><th>Terdaftar</th><th>Status</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>${OPERATORS.map((o) => `<tr class="${o.status === 'DISABLED' ? 'off' : ''}"><td><b>${o.full_name}</b><small>${o.email}</small></td><td class="hide-s">${o.phone || '<span class="muted">Tidak diisi</span>'}</td><td class="hide-s">${date(o.created_at)}</td><td class="st-cell">${badge(o.status === 'ACTIVE' ? ['Aktif', 'ok'] : ['Nonaktif', 'off'])}</td><td class="act"><button class="btn btn-sm btn-plain ${o.status === 'ACTIVE' ? 'btn-danger-text' : ''}" data-act="op-toggle:${o.id}">${o.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>`).join('')}</tbody></table>${foot()}</section>`);
}
function masuk() {
  return `<main class="login"><div class="login-side"><img src="../customer/assets/bus-3d.webp" alt=""><p class="heading">Atur jadwal, armada, dan penjualan dari satu tempat.</p></div><form class="login-form" data-form="login"><span class="brand">Nusa<span>Trans</span></span><h1 class="title">Masuk sebagai <b>Admin</b></h1><div class="form"><label class="fs"><span>Email</span><input type="email" value="admin@example.test"></label><label class="fs"><span>Kata sandi</span><input type="password" value="contohsandi12"></label><button class="btn btn-block btn-primary">Masuk</button></div><p class="muted small" style="margin-top:16px">Akun admin dibuat oleh pengelola sistem.</p></form></main>`;
}

/* ---------- Dialog ---------- */
const dialog = (title, body, ok, cls = 'btn-primary', act = 'dismiss') => `<div class="scrim" data-close="dialog"><div class="dialog" role="alertdialog" aria-modal="true" aria-label="${title}" tabindex="-1"><div class="dialog-head"><h2 class="heading">${title}</h2></div>${body}<div class="dialog-actions"><button class="btn btn-secondary" data-close="dialog">Batal</button><button class="btn ${cls}" data-act="${act}">${ok}</button></div></div></div>`;
const f1 = (l, v = '', extra = '') => `<label class="fs"><span>${l}</span><input value="${v}" ${extra}></label>`;
function showDialog(html) { $('#overlay').innerHTML = html; $('.dialog').focus(); }
function toast(t) { $('#toast').innerHTML = `<div class="toast">${icon('check')}${t}</div>`; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').innerHTML = ''; }, 3200); }

const ACT = {
  month: (i) => { ui.bulan = Number(i); render(); },
  year: (d) => { ui.tahun += Number(d); render(); },
  pdf: () => { const old = document.title; document.title = reportData().file; print(); document.title = old; },
  menu: () => { $('.side').classList.toggle('open'); $('#overlay').innerHTML = '<div class="drawer-scrim" data-close="menu"></div>'; },
  logout: () => showDialog(dialog('Keluar dari akun?', '<p class="muted">Anda perlu masuk lagi untuk mengelola jadwal.</p>', 'Keluar', 'btn-danger', 'go-login')),
  'go-login': () => { location.hash = 'masuk'; },
  prev: () => { ui.offset -= 1; render(); }, next: () => { ui.offset += 1; render(); }, today: () => { ui.offset = 1; render(); },
  new: () => { ui.form = { fleet_id: 'f3', route_id: 'r7', departure_at: at(3, 18), arrival_at: at(4, 2), unit_price: 210000, sold: 0, status: 'DRAFT', operators: [] }; showDeparture(); render(); },
  'close-form': () => { ui.form = null; render(); },
  edit: (id) => { ui.form = { ...by(SCHEDULES, id) }; showDeparture(); location.hash = 'jadwal'; },
  publish: (id) => { const s = by(SCHEDULES, id); showDialog(dialog('Terbitkan jadwal ini?', `<p class="muted">Pelanggan langsung dapat memesan. Setelah terbit, rute, armada, waktu, dan harga ${rp(s.unit_price)} tidak dapat diubah atau dibatalkan.</p>`, 'Terbitkan', 'btn-primary', `publish-ok:${id}`)); },
  'publish-ok': (id) => { by(SCHEDULES, id).status = 'PUBLISHED'; render(); toast('Jadwal diterbitkan'); },
  cancel: (id) => showDialog(dialog('Batalkan draf ini?', '<p class="muted">Jadwal yang dibatalkan tidak dapat dibuka kembali.</p>', 'Batalkan Draf', 'btn-danger', `cancel-ok:${id}`)),
  'cancel-ok': (id) => { by(SCHEDULES, id).status = 'CANCELLED'; render(); toast('Draf dibatalkan'); },
  unassign: (id, o) => { const s = by(SCHEDULES, id); s.operators = s.operators.filter((x) => x !== o); render(); toast('Petugas dilepas dari jadwal'); },
  row: (d) => { const L = ui.layout; const n = L.rows + Number(d); if (n < 1 || n > 25) { return; } const cols = colsOf(by(FLEETS, L.id)).filter(Boolean); cols.forEach((c) => (Number(d) > 0 ? L.seats.add(`${n}${c}`) : L.seats.delete(`${L.rows}${c}`))); L.rows = n; render(); },
  'fleet-save': () => { by(FLEETS, ui.layout.id).seats = [...ui.layout.seats]; ui.layout = null; render(); toast('Denah kursi disimpan'); },
  'fleet-toggle': (id) => { const f = by(FLEETS, id); const on = f.status === 'ACTIVE'; showDialog(dialog(`${on ? 'Nonaktifkan' : 'Aktifkan'} ${f.name}?`, `<p class="muted">${on ? 'Armada tidak dapat dipakai untuk jadwal baru. Jadwal yang sudah terbit tetap berjalan.' : 'Armada dapat dipakai lagi untuk jadwal baru.'}</p>`, on ? 'Nonaktifkan' : 'Aktifkan', on ? 'btn-danger' : 'btn-primary', `fleet-ok:${id}`)); },
  'fleet-ok': (id) => { const f = by(FLEETS, id); f.status = f.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'; render(); toast(`Armada ${f.status === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan'}`); },
  'fleet-new': () => showDialog(dialog('Tambah armada', `<div class="form">${f1('Kode, contoh BUS-005')}${f1('Nama')}<div class="two"><label class="fs"><span>Jenis</span><select><option>Bus</option><option>Travel</option></select></label>${f1('Jumlah baris', '8', 'inputmode="numeric"')}</div><p class="muted small">Denah dibuat otomatis dan dapat disesuaikan setelah disimpan. Kode dan jenis tidak dapat diubah.</p></div>`, 'Simpan')),
  'route-new': () => showDialog(dialog('Tambah rute', `<div class="form">${f1('Kode, contoh BDG-JKT')}<div class="two">${f1('Kota asal')}${f1('Kota tujuan')}</div>${f1('Titik naik')}${f1('Titik turun')}<p class="muted small">Arah sebaliknya dibuat sebagai rute terpisah.</p></div>`, 'Simpan')),
  'route-edit': (id) => { const r = by(ROUTES, id); showDialog(dialog('Ubah rute', `<div class="form">${f1('Kode (tetap)', r.route_code, 'readonly')}<div class="two">${f1('Kota asal', r.origin_city)}${f1('Kota tujuan', r.destination_city)}</div>${f1('Titik naik', r.boarding_point)}${f1('Titik turun', r.dropping_point)}<label class="fs"><span>Status</span><select><option>Aktif</option><option ${r.status === 'INACTIVE' ? 'selected' : ''}>Nonaktif</option></select></label><p class="muted small">Jadwal yang sudah dibuat tetap memakai data lama.</p></div>`, 'Simpan')); },
  'op-new': () => showDialog(dialog('Tambah petugas', `<div class="form">${f1('Nama lengkap')}${f1('Email')}${f1('Telepon (opsional)')}${f1('Kata sandi awal, 12–128 karakter', '', 'type="password"')}<p class="muted small">Nama dan email tidak dapat diubah admin setelah disimpan.</p></div>`, 'Simpan')),
  'op-toggle': (id) => { const o = by(OPERATORS, id); const on = o.status === 'ACTIVE'; showDialog(dialog(`${on ? 'Nonaktifkan' : 'Aktifkan'} akun ini?`, `<p class="muted">${on ? `${o.full_name} tidak dapat masuk atau memindai tiket, termasuk pada jadwal yang sudah ditugaskan.` : `${o.full_name} dapat masuk dan bertugas kembali.`}</p>`, on ? 'Nonaktifkan' : 'Aktifkan', on ? 'btn-danger' : 'btn-primary', `op-ok:${id}`)); },
  'op-ok': (id) => { const o = by(OPERATORS, id); o.status = o.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'; render(); toast(`Akun ${o.status === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan'}`); },
  dismiss: () => { $('#overlay').innerHTML = ''; toast('Contoh saja, data tidak disimpan'); }
};

function render() {
  const [path, query] = (location.hash.slice(1) || 'ringkasan').split('?'); const [page, a, b] = path.split('/'); const q = new URLSearchParams(query);
  const views = { ringkasan: () => ringkasan(q), jadwal: () => (a ? jadwalDetail(a) : jadwal()), laporan: () => laporan(q), pesanan: () => pesanan(a), pembayaran: () => pembayaran(a, b), armada: () => armada(a), rute, petugas, masuk };
  const out = (views[page] || views.ringkasan)(); const [html, over] = Array.isArray(out) ? out : [out, ''];
  $('#root').innerHTML = html; $('#overlay').innerHTML = over;
  fitPaper();
  if (over) { $('.drawer').focus(); }
}
addEventListener('resize', fitPaper);
addEventListener('hashchange', () => { if (!location.hash.startsWith('#jadwal')) { ui.form = null; } render(); if (!location.hash.includes('/')) { scrollTo(0, 0); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { const c = $('#overlay [data-close]'); if (c) { c.click(); } } });
addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close && (close === e.target || close.tagName === 'BUTTON' || close.contains(e.target) && !e.target.closest('.dialog'))) { const t = close.dataset.close; if (t === 'dialog') { $('#overlay').innerHTML = ''; } else if (t === 'menu') { render(); } else { location.hash = t; } return; }
  const act = e.target.closest('[data-act]'); if (act) { const [n, ...args] = act.dataset.act.split(':'); ACT[n](...args); return; }
  const set = e.target.closest('[data-set]'); if (set) { const [k, v] = set.dataset.set.split(':'); ui[k] = v; if (k === 'bayar' && location.hash.includes('/')) { location.hash = 'pembayaran'; } else { render(); } return; }
  const jump = e.target.closest('[data-go-hash]'); if (jump) { location.hash = jump.dataset.goHash; return; }
  const seat = e.target.closest('[data-seat]'); if (seat) { const l = seat.dataset.seat; ui.layout.seats.has(l) ? ui.layout.seats.delete(l) : ui.layout.seats.add(l); const x = $('.seat-plan-lie').scrollLeft; render(); $('.seat-plan-lie').scrollLeft = x; return; }
  const row = e.target.closest('tr[data-go]'); if (row && !e.target.closest('a,button')) { location.hash = row.dataset.go; }
});
addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.sel) { ui[t.dataset.sel] = t.dataset.sel === 'span' ? Number(t.value) : t.value; render(); }
  if (t.dataset.assign && t.value) { by(SCHEDULES, t.dataset.assign).operators.push(t.value); render(); toast('Petugas ditugaskan'); }
  const f = t.closest('[data-form="schedule"]');
  if (f) { const n = t.name; Object.assign(ui.form, { fleet_id: f.fleet_id.value, route_id: f.route_id.value, departure_at: fromInput(f.d1.value, f.t1.value), arrival_at: fromInput(f.d2.value, f.t2.value), unit_price: Number(f.price.value.replace(/\D/g, '')) || 0 }); showDeparture(); render(); $(`[name="${n}"]`).focus(); }
});
addEventListener('submit', (e) => { e.preventDefault(); if (e.target.dataset.form === 'login') { location.hash = 'ringkasan'; } if (e.target.dataset.form === 'schedule') { const old = ui.form.id && by(SCHEDULES, ui.form.id); if (old) { Object.assign(old, ui.form); } else { SCHEDULES.push({ ...ui.form, id: `n${SCHEDULES.length}` }); } ui.form = null; render(); toast('Draf jadwal disimpan'); } });
render();
