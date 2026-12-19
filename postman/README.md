# Postman — Travel Booking demo (Phase 09)

Files
- `travel-booking.postman_collection.json` — Collection v2.1, **all 47 public routes** in demo order (generated: `node scripts/testing/build-postman.js`; it fails if a registry route is missing).
- `local.postman_environment.example.json` — environment template with blank secrets. Copy it, fill locally, never commit the filled copy (`postman/*.postman_environment.json` is git-ignored).
- Older per-service collections remain for focused debugging.

Prerequisites
1. MySQL provisioned, `npm run keys:dev`, all services running (`npm run start:all`) with their `.env` files (see `docs/SETUP-NEW-DEVICE.md`).
2. An ADMIN account (controlled seed). Enter `admin_email`, `admin_password` and a throw-away `demo_password` **locally** in the environment.
3. For folder 05–06 only: Midtrans **Sandbox** credentials on Payment Service and a reachable HTTPS notification URL. Without them those folders show expected non-success statuses and the ticket requests skip.

Run order: 00 → 09. Folder 05 contains a **manual** step: pay in the official Sandbox simulator. The collection never imitates a provider notification; the only webhook request is a forged one that must return `401`. After the server verifies the real notification the booking becomes `CONFIRMED`; run "Booking status" again, then folder 06.

Verified (2026-12-19, cloud session, real processes + MySQL, no provider): `newman run` → 65 requests, 83 assertions, 0 failed. Ticket validate/check-in and QR steps skip until a booking is CONFIRMED.

Limits: Postman cannot prove races, row locks or restart safety — see `npm run test:e2e`. Gateway rate limits apply (login 10/min/IP, register 5/min/IP, admin mutation 30/min/actor); wait a minute between repeated runs. The collection clears tokens/passwords at the end (folder 09). Inspect any export before sharing.
