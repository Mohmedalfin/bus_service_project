// Data simulasi. Bentuk field mengikuti ManifestItem dan Trip di PRD-05.
{
  const P = { bus: '<rect x="4" y="3.5" width="16" height="14" rx="3"/><path d="M4 11h16M7 20v-2.5M17 20v-2.5"/>', back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', chev: '<path d="M9 6l6 6-6 6"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16v.01"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', refresh: '<path d="M20 12a8 8 0 11-2.3-5.7M20 4v4.5h-4.5"/>', mail: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 8l8 5.5L20 8"/>', lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>', photo: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.3"/>', logout: '<path d="M14 4H7a2 2 0 00-2 2v12a2 2 0 002 2h7M10.5 12H20M16.5 8.5L20 12l-3.5 3.5"/>' };
  const icon = (n, c = '') => `<svg class="icon ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
  const $ = (s) => document.querySelector(s);
  const brand = '<span class="brand">Nusa<i>Trans</i></span>';
  const NAMES = 'Dimas Prasetyo,Sari Wulandari,Budi Hartono,Rina Kusuma,Agus Salim,Maya Lestari,Fajar Nugroho,Intan Permata,Yusuf Rahman,Dewi Anggraini,Hendra Wijaya,Nadia Putri,Rizky Ramadhan,Lina Marlina,Tono Sugiarto,Ayu Maharani,Bayu Saputra,Citra Dewanti,Eko Purnomo,Fitri Handayani,Galih Pratama,Hana Safitri'.split(',');
  const seats = (n, used) => Array.from({ length: n }, (_, i) => ({ seat_label: `${1 + Math.floor(i / 4)}${'ABCD'[i % 4]}`, passenger_name: NAMES[i % NAMES.length], used: used(i) ? `12:${String(2 + i % 17).padStart(2, '0')}` : null }));
  const TRIPS = {
    s1: { time: '13:00', opens: '12:00', from: 'Surabaya', to: 'Jakarta', board: 'Terminal Purabaya', drop: 'Terminal Pulo Gebang', fleet: 'Eksekutif 07', state: 'open', pax: seats(22, (i) => [0, 1, 2, 4, 5, 7, 8, 11, 12].includes(i)) },
    s2: { time: '17:00', opens: '16:00', from: 'Surabaya', to: 'Yogyakarta', board: 'Terminal Purabaya', drop: 'Terminal Giwangan', fleet: 'HiAce 02', state: 'soon', pax: seats(7, () => false) },
    s0: { time: '08:00', opens: '07:00', from: 'Surabaya', to: 'Malang', board: 'Terminal Purabaya', drop: 'Terminal Arjosari', fleet: 'Ekonomi 01', state: 'done', pax: seats(14, (i) => i !== 9).map((p) => ({ ...p, used: p.used && p.used.replace('12:', '07:') })) }
  };
  const SCREENS = [['masuk', 'Masuk'], ['tugas', 'Tugas saya'], ['jadwal/s1/pindai', 'Pindai tiket'], ['jadwal/s1/penumpang', 'Daftar penumpang'], ['jadwal/s2/pindai', 'Check-in belum dibuka'], ['jadwal/s0/pindai', 'Sudah berangkat'], ['tugas-kosong', 'Tanpa tugas']];
  const SAMPLES = [['ok', 'Tiket sah'], ['used', 'Sudah dipakai'], ['bad', 'Tidak berlaku di jadwal ini'], ['lost', 'Koneksi putus saat check-in'], ['off', 'Penugasan dicabut']];
  const ui = { result: null, pax: null, filter: 'semua', fresh: null };
  let timer;

  // Pola mirip QR untuk gambar kamera. Tidak dapat dipindai.
  const qr = () => { const f = (x, y) => [[0, 0], [16, 0], [0, 16]].some(([a, b]) => x >= a - 1 && x < a + 8 && y >= b - 1 && y < b + 8); let s = ''; for (let y = 0; y < 23; y += 1) { for (let x = 0; x < 23; x += 1) { if (!f(x, y) && (x * 7 + y * 13 + x * y * 5) % 11 < 5) { s += `M${x} ${y}h1v1h-1z`; } } } return `<path d="${s}"/>` + [[0, 0], [16, 0], [0, 16]].map(([a, b]) => `<path d="M${a} ${b}h7v7h-7zM${a + 1} ${b + 1}v5h5v-5z" fill-rule="evenodd"/><path d="M${a + 2} ${b + 2}h3v3h-3z"/>`).join(''); };
  const scene = `<svg class="scene" viewBox="0 0 360 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="360" height="520" fill="#46557c"/><path d="M0 0h360v150H0z" fill="#5d6e99"/><path d="M-20 30h210v210H-20z" fill="#7f93c2"/><path d="M0 60h176v70H0z" fill="#34436a"/><circle cx="60" cy="244" r="30" fill="#25304e"/><circle cx="60" cy="244" r="12" fill="#8c99b8"/><path d="M0 262h360v258H0z" fill="#3a4666"/>
    <g transform="rotate(-4 180 270)"><path d="M250 330c40 0 58 30 60 80l10 130H150l-8-90z" fill="#c98f6b"/><rect x="82" y="86" width="196" height="372" rx="26" fill="#10182f"/><rect x="90" y="94" width="180" height="356" rx="19" fill="#fff"/><path d="M90 113a19 19 0 0119-19h142a19 19 0 0119 19v21H90z" fill="#3F6FD8"/><text x="104" y="120" fill="#fff" font-size="12" font-weight="700">Tiket Perjalanan</text><text x="104" y="160" fill="#0F1B3D" font-size="20" font-weight="800">SUB</text><text x="222" y="160" fill="#0F1B3D" font-size="20" font-weight="800">JKT</text><path d="M150 153h62" stroke="#A9C4F5" stroke-width="2" stroke-dasharray="4 4"/><g transform="translate(111 196) scale(6)" fill="#0F1B3D">${qr()}</g><rect x="110" y="354" width="140" height="8" rx="4" fill="#D5DBE8"/><rect x="134" y="370" width="92" height="8" rx="4" fill="#E6EBF5"/><path d="M262 300c22-6 40 6 38 22s-30 14-42 10z" fill="#dba27c"/></g>
    <path d="M92 210v-20a14 14 0 0114-14h20M234 176h20a14 14 0 0114 14v20M268 320v20a14 14 0 01-14 14h-20M126 354h-20a14 14 0 01-14-14v-20" fill="none" stroke="#3F6FD8" stroke-width="8" stroke-linecap="round"/></svg>`;

  const boarded = (t) => t.pax.filter((p) => p.used).length;
  const task = (id) => { const t = TRIPS[id]; return `<a class="task" href="#jadwal/${id}/${t.state === 'done' ? 'penumpang' : 'pindai'}"><b>${t.time}</b><span><strong>${t.from} ke ${t.to}</strong><span class="muted">${t.state === 'done' ? 'Sudah berangkat' : `Check-in dibuka ${t.opens}`}</span></span>${icon('chev')}</a>`; };

  function result(t) {
    const p = ui.pax;
    const next = '<button class="btn" data-act="next">Pindai berikutnya</button>';
    const box = (tone, ic, head, body, acts) => `<div class="result ${tone}" role="alert"><p class="verdict">${icon(ic)}${head}</p><div class="who">${body}</div><div class="acts">${acts}</div></div>`;
    const person = `<small>Kursi</small><span class="seat">${p.seat_label}</span><span class="name">${p.passenger_name}</span>`;
    return {
      ok: () => box('ok', 'check', 'Tiket sah', person, '<button class="btn" data-act="board">Konfirmasi naik</button><button class="btn ghost" data-act="next">Batal</button>'),
      used: () => box('warn', 'alert', 'Tiket sudah dipakai', `${person}<p>Naik pukul ${p.used} WIB. Cocokkan nama dengan penumpang di depan Anda.</p>`, next),
      bad: () => box('no', 'close', 'Tidak berlaku', `<span class="say">Tiket ini bukan untuk ${t.from} ke ${t.to} pukul ${t.time}.</span><p>Minta penumpang memeriksa jadwal pada e-ticketnya.</p>`, next),
      lost: () => box('wait', 'refresh', 'Belum pasti tercatat', `${person}<p>Koneksi terputus saat menyimpan. Coba lagi aman, penumpang tidak akan tercatat dua kali.</p>`, '<button class="btn" data-act="board">Coba lagi</button><button class="btn ghost" data-go="penumpang">Lihat daftar penumpang</button>'),
      off: () => box('wait', 'lock', 'Penugasan berubah', '<span class="say">Anda tidak lagi bertugas di jadwal ini.</span><p>Hubungi admin bila ini keliru.</p>', '<button class="btn" data-hash="tugas">Ke Tugas saya</button>')
    }[ui.result]();
  }

  function trip(id, tab) {
    const t = TRIPS[id]; const n = boarded(t); const list = t.pax.filter((p) => ui.filter === 'semua' || (ui.filter === 'naik') === Boolean(p.used));
    const off = (k) => (tab === k ? '' : ' off');
    const cam = t.state === 'open'
      ? `<section class="cam${off('pindai')}" aria-label="Kamera">${scene}<p class="cam-tip">Arahkan ke QR pada e-ticket</p><div class="cam-foot"><div><b>${n} dari ${t.pax.length}</b><span>sudah naik</span></div><button class="btn" data-act="photo">${icon('photo')}Pakai foto</button></div>${ui.result ? result(t) : ''}</section>`
      : t.state === 'soon'
        ? `<section class="shut${off('pindai')}"><p class="muted">Check-in dibuka pukul</p><b class="big">${t.opens}</b><p>Satu jam sebelum bus berangkat. Pemindaian baru bisa dipakai mulai jam itu.</p><button class="btn btn-secondary" data-go="penumpang">Lihat penumpang</button></section>`
        : `<section class="shut${off('pindai')}"><p class="muted">Check-in ditutup pukul</p><b class="big">${t.time}</b><p>${n} dari ${t.pax.length} penumpang naik.</p><button class="btn btn-secondary" data-go="penumpang">Lihat penumpang</button></section>`;
    return `<header class="top"><a class="icon-btn" href="#tugas" aria-label="Kembali ke Tugas saya">${icon('back')}</a><div class="where"><b>${t.from} ke ${t.to}</b><span>${t.time}, ${t.fleet}</span></div><button class="icon-btn" aria-label="Muat ulang">${icon('refresh')}</button></header>
      <div class="options options-segmented switch"><button data-go="pindai" class="${tab === 'pindai' ? 'on' : ''}">Pindai</button><button data-go="penumpang" class="${tab === 'penumpang' ? 'on' : ''}">Penumpang</button></div>
      <div class="pane">${cam}<section class="pax-pane${off('penumpang')}"><div class="scroll">
        <div class="tally"><b>${n} dari ${t.pax.length} naik</b><span class="muted">${t.pax.length - n} belum</span></div>
        <div class="seats" role="img" aria-label="${n} dari ${t.pax.length} kursi sudah naik">${t.pax.map((p) => `<span class="${p.used ? 'on' : ''}${ui.fresh === p.seat_label ? ' new' : ''}">${p.seat_label}</span>`).join('')}</div>
        <div class="options options-segmented filter">${[['semua', 'Semua'], ['belum', 'Belum naik'], ['naik', 'Sudah naik']].map(([k, l]) => `<button data-filter="${k}" class="${ui.filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="list">${list.map((p) => `<div class="pax"><b>${p.seat_label}</b><strong>${p.passenger_name}</strong><span class="badge ${p.used ? 'tone-bg-ok' : 'tone-bg-off'}">${p.used ? `Naik ${p.used}` : 'Belum naik'}</span></div>`).join('') || '<p class="empty muted">Tidak ada penumpang pada pilihan ini.</p>'}</div>
      </div></section></div>`;
  }

  const header = `<header class="top">${brand}<span class="avatar" aria-label="Akun Joko Santoso">JS</span><a class="icon-btn" href="#masuk" aria-label="Keluar">${icon('logout')}</a></header>`;
  const VIEW = {
    masuk: () => `<main class="login">${brand}<h2 class="title">Masuk sebagai <b>Petugas</b></h2><form><div class="tf"><div class="tf-box">${icon('mail')}<div class="tf-control"><input id="em" placeholder=" " autocomplete="off"><label for="em">Email</label></div></div></div><div class="tf"><div class="tf-box">${icon('lock')}<div class="tf-control"><input id="pw" type="password" placeholder=" " autocomplete="off"><label for="pw">Kata sandi</label></div></div></div><button class="btn btn-primary btn-block" style="min-height:56px">Masuk</button></form><p class="muted">Akun petugas dibuat oleh admin.</p></main>`,
    tugas: () => { const t = TRIPS.s1; return `${header}<main class="scroll"><div class="tasks"><h1 class="title">Tugas saya <b>Sabtu, 26 Desember</b></h1><article class="now"><div class="now-body"><div class="now-time"><b>${t.time}</b><span>${t.fleet}<br>${boarded(t)} dari ${t.pax.length} naik</span></div><div class="stops"><div><b>${t.from}</b><span>${t.board}</span></div><div><b>${t.to}</b><span>${t.drop}</span></div></div></div><div class="now-foot"><span><b>Check-in dibuka</b>Tutup 40 menit lagi</span><button class="btn" data-hash="jadwal/s1/pindai">Mulai pindai</button></div></article><div class="later"><section><h2>Hari ini</h2><div class="list">${task('s2')}${task('s0')}</div></section><section><h2>Minggu, 27 Desember</h2><div class="list"><a class="task" href="#jadwal/s2/pindai"><b>07:00</b><span><strong>Surabaya ke Malang</strong><span class="muted">Check-in dibuka 06:00</span></span>${icon('chev')}</a></div></section></div></div></main>`; },
    'tugas-kosong': () => `${header}<main class="scroll"><h1 class="title">Tugas saya <b>Sabtu, 26 Desember</b></h1><div class="shut" style="margin:20px 0;min-height:320px">${icon('bus', 'lg')}<p class="heading">Belum ada tugas</p><p class="muted">Jadwal muncul di sini setelah admin menugaskan Anda.</p><button class="btn btn-secondary">${icon('refresh', 'sm')}Muat ulang</button></div></main>`
  };

  const route = () => location.hash.slice(1) || 'tugas';
  function render() {
    const [name, id, tab] = route().split('/');
    $('#app').className = `app app-${name === 'jadwal' ? 'trip' : 'tasks'}`;
    const y = $('.pax-pane .scroll')?.scrollTop;
    $('#app').innerHTML = name === 'jadwal' ? trip(id, tab) : VIEW[name]();
    if (y && name === 'jadwal') { $('.pax-pane .scroll').scrollTop = y; }
    $('#screens').innerHTML = SCREENS.map(([h, l]) => `<a href="#${h}" class="${h === route() ? 'on' : ''}">${l}</a>`).join('');
  }
  function scan(kind) {
    const pax = TRIPS.s1.pax; ui.pax = (kind === 'used' ? pax.find((p) => p.used) : pax.find((p) => !p.used)) || pax[0]; ui.result = kind;
    if (route() === 'jadwal/s1/pindai') { render(); } else { location.hash = 'jadwal/s1/pindai'; }
  }
  function toast(text) { const d = document.createElement('div'); d.className = 'toast-region'; d.setAttribute('role', 'status'); d.innerHTML = `<div class="toast">${icon('check')}${text}</div>`; $('#app').append(d); clearTimeout(timer); timer = setTimeout(() => d.remove(), 2600); }
  const ACT = { next: () => { ui.result = null; render(); }, photo: () => scan('ok'), board: () => { const p = ui.pax; p.used = '12:20'; ui.result = null; ui.fresh = p.seat_label; render(); ui.fresh = null; toast(`${p.seat_label} ${p.passenger_name} sudah naik`); } };

  $('#samples').innerHTML = SAMPLES.map(([k, l]) => `<button data-sample="${k}">${l}</button>`).join('');
  addEventListener('hashchange', () => { if (route() !== 'jadwal/s1/pindai') { ui.result = null; } ui.filter = 'semua'; render(); });
  addEventListener('submit', (e) => { e.preventDefault(); location.hash = 'tugas'; });
  addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) { return; } const d = b.dataset;
    if (d.act) { ACT[d.act](); }
    if (d.sample) { scan(d.sample); }
    if (d.go) { location.hash = route().replace(/[^/]+$/, d.go); }
    if (d.hash) { location.hash = d.hash; }
    if (d.filter) { ui.filter = d.filter; render(); }
    if (d.device) { $('#device').className = `device ${d.device}`; document.querySelectorAll('[data-device]').forEach((x) => x.classList.toggle('on', x === b)); }
  });
  render();
}
