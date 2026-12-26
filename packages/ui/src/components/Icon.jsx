// Ikon mockup (gaya garis). Dekoratif: disembunyikan dari pembaca layar.
const PATHS = {
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="3" /><path d="M4 8l8 5.5L20 8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="3" /><path d="M8 10.5V8a4 4 0 018 0v2.5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="3" /><path d="M11 18h2" /></>,
  download: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" />,
  chev: <path d="M9 6l6 6-6 6" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  pin: <><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.3-5.2 6.5-5.2s5.7 1.7 6.5 5.2M16 4.8a3.5 3.5 0 010 6.4M18 15c2 .6 3.3 2.2 3.8 5" /></>,
  home: <path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />,
  hist: <path d="M3.5 12a8.5 8.5 0 108.5-8.5A8.5 8.5 0 004.8 8M3 4v4.5h4.5M12 7.5V12l3 2" />,
  bus: <><rect x="4" y="3.5" width="16" height="14" rx="3" /><path d="M4 11h16M7 20v-2.5M17 20v-2.5" /><circle cx="8" cy="14.2" r=".8" /><circle cx="16" cy="14.2" r=".8" /></>,
  van: <><path d="M3 16V9a3 3 0 013-3h8l5 5v5a1 1 0 01-1 1H4a1 1 0 01-1-1z" /><circle cx="8" cy="17.5" r="1.8" fill="#fff" /><circle cx="16.5" cy="17.5" r="1.8" fill="#fff" /><path d="M14 6v5h5" /></>,
  swap: <path d="M7 4v14M3.5 14.5L7 18l3.5-3.5M17 20V6M13.5 9.5L17 6l3.5 3.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  shield: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2.2 2.2L15.5 10" /></>,
  door: <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M12 3v18M9.5 12h.01M14.5 12h.01" /></>,
  wheel: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2" /><path d="M3.8 11h5.5M14.7 11h5.5M12 14v6.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18M16 14.5h2" /></>,
  refresh: <path d="M20 12a8 8 0 11-2.3-5.7M20 4v4.5h-4.5" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.01" /></>,
  ticket: <><path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H6a2 2 0 01-2-2v-3a2 2 0 000-4z" /><path d="M14 5v2.5M14 10.8v2.4M14 16.5V19" /></>,
  bell: <><path d="M6 10a6 6 0 0112 0c0 5 2 6.5 2 6.5H4S6 15 6 10z" /><path d="M10 20a2.2 2.2 0 004 0" /></>,
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5.5M12 16v.01" /></>,
  dot: <circle cx="12" cy="12" r="5.5" strokeWidth="3" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  down: <path d="M6 9l6 6 6-6" />,
  prev: <path d="M15 6l-6 6 6 6" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <path d="M4 4l16 16M9.9 5.8A9 9 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 01-2.8 3.5M6.2 7.4A15.6 15.6 0 002.5 12s3.5 6.5 9.5 6.5a9 9 0 004-.9M10 10a3 3 0 004.1 4.1" />,
  logout: <path d="M14 4H7a2 2 0 00-2 2v12a2 2 0 002 2h7M10.5 12H20M16.5 8.5L20 12l-3.5 3.5" />,
  edit: <path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19zM14.5 6.5l3 3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  photo: <><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" /><circle cx="12" cy="13" r="3.3" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  route: <><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3.5 3.5 0 000-7H9a3.5 3.5 0 010-7h6.5" /></>,
  report: <path d="M6 3.5h8l4.5 4.5V19a1.5 1.5 0 01-1.5 1.5H6A1.5 1.5 0 014.5 19V5A1.5 1.5 0 016 3.5zM14 3.5V8h4.5M8.5 17v-3M11.5 17v-5.5M14.5 17v-2" />,
};

export function Icon({ name, className = '' }) {
  return (
    <svg className={`icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
