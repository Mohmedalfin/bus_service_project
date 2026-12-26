# @travel-booking/ui

Kode yang dipakai lebih dari satu aplikasi frontend (`apps/web-customer`, `apps/web-admin`, `apps/web-operator`). Aturan desainnya ada di [`docs/frontend/ui-audit-and-design-system.md`](../../docs/frontend/ui-audit-and-design-system.md).

| Impor | Isi |
|---|---|
| `@travel-booking/ui` | Komponen, format tanggal/uang, validasi bantu, `apiRequest`, `createErrorMessages`, `useTokenSession`, `useAsync`, `useNow`, `useLiveRefresh`, `createUseForm`, `Disclosure`, `list`/`listAll`, `placeSeats` |
| `@travel-booking/ui/styles.css` | Font, token, gaya dasar, gaya komponen |
| `@travel-booking/ui/testing` | `mockFetch`, `mockMatchMedia`, dan pembuat jawaban API untuk uji |

- Aplikasi memberikan hal yang berbeda: rute, pesan galat khusus, kunci sesi, dan peran yang dilayani.
- Tidak memuat aturan bisnis, GSAP, atau Lenis. Tambahkan sesuatu ke sini hanya bila sudah dipakai dua aplikasi.
- Paket ini tidak dibuild sendiri; Vite milik aplikasi memproses sumbernya. Uji: `npm run ui:test` dari root.
