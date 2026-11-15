# Quantum Galaxy

Booking website and local booking API for Quantum Galaxy gaming lounge.

## What it does

- Customers can register, sign in, check live availability, create and cancel bookings, and view their own bookings. Successful bookings show a printable ticket with the member name, session details, amount due at the lounge, and a booking-reference QR.
- The player hub includes a QR membership pass, tier progress, achievements, session history, points ledger, redeemable rewards, and vouchers.
- The member hub also features staff-published lounge promotions and announcements.
- Members earn 10 XP per completed hour and a 50 XP bonus at every fifth completed visit. Tier savings are 5% at Gamer, 10% at Elite, and 15% at Galaxy Legend; GTA VI's special rate is not discounted.
- Staff accounts land on a dedicated operations desk, where they can create walk-in member accounts, look up members by ID, phone, or booking reference, award documented bonus points, manage limited-use promo codes and member announcements, review GTA VI requests, check guests in, complete sessions, mark vouchers used, and update station status.
- Staff can download a real `.xlsx` workbook with user, booking, loyalty-ledger, and voucher sheets. Password hashes and session tokens are excluded; the workbook contains customer personal data and should be stored securely.
- GTA VI requests start on 19 November 2026 at ₹250/hour and can be booked up to 180 days ahead. They remain pending until staff approval and hold their PS5 time while awaiting review; approval rechecks the setup's availability.
- Regular booking uses a date-first flow: select the session length and date, then view live start times, a selected/unavailable legend, and a visual breakdown of each consecutive slot. The date summary stays compact in the time step and has a back control.
- Regular PS5 and VR sessions run 16:00–00:00; the gaming café is open 15:30–00:00. GTA VI release bookings have separate event hours and rules.
- The standalone `/gta6` page has a live countdown and the same two-step date/time flow. GTA VI sessions run 10:00–00:00 with a 13:00–15:00 daily break; launch-day slots 10:00–13:00 and 17:00–19:00 are pre-booked.
- Staff can create percentage or fixed-amount promo codes with a total redemption cap. Codes are validated when applied and their limits are enforced when a booking is placed; eligible codes can stack with membership savings, but not with GTA VI pricing.
- The API stores accounts, reservations, and station availability in SQLite.
- The booking rules reflect one PS5 setup with one screen and one VR setup. Each setup can have only one overlapping reservation at a time; PS5 and VR reservations can run concurrently.

## Current prices and booking rules

| Service | Price | Booking length |
| --- | ---: | --- |
| PS5, 1 player | ₹200/hour | 1–8 hours |
| PS5, 2 players | ₹300/hour | 1–8 hours |
| PS5, 3 players | ₹360/hour | 1–8 hours |
| PS5, 4 players | ₹400/hour | 1–8 hours |
| VR | ₹100 per 20 minutes | 20-minute increments, up to 4 hours |
| GTA VI pre-booking | ₹250/hour | 1–9 hours, from 19 November 2026 up to 180 days ahead; staff approval required |

Regular bookings are offered from 16:00 to midnight, up to 180 days ahead. PS5 sessions are capped at eight hours so they end by closing; VR remains capped at four hours. GTA VI release bookings instead run 10:00–00:00, with a 13:00–15:00 daily break and additional launch-day booked intervals. The gaming café is open 15:30–00:00. Contact the lounge on WhatsApp or by calling 9037004160, or visit Instagram at `@quantumgalaxy.in`. Online payment and automated WhatsApp booking confirmations are not configured; ticket amounts are due at the lounge.

## Run locally

Requirements: Node.js 22.13 or later.

In PowerShell from the project directory:

```powershell
cd backend
npm start
```

Open [http://localhost:4000](http://localhost:4000). The API creates `backend/data/lounge.db` on first run and seeds the two physical stations, but does not create sample customer accounts. Existing database files are preserved when the server starts.

Customers can create an account from the site. To grant staff access to an account you control, first register it, then run this from the `backend` directory, replacing the email:

```powershell
node -e "const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync('data/lounge.db'); console.log('Staff accounts updated:', db.prepare('UPDATE users SET role=? WHERE email=?').run('staff', process.argv[1]).changes)" staff@example.com
```

Keep the database file private and back it up regularly. Do not use the local server as a public production deployment without configuring HTTPS, production hosting, database backups, and appropriate operational access.

## Main API routes

- `GET /api/health`, `/api/stations`, `/api/availability`
- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout`
- `GET /api/me`, `/api/me/bookings`, `/api/me/qr`
- `POST /api/bookings`, `POST /api/bookings/:id/cancel`, `GET /api/me/bookings/:id/qr`, `POST /api/promo-codes/validate`
- Staff-only: `GET /api/admin/overview`, `POST /api/admin/members/walkin`, `POST /api/admin/scan`, `POST /api/admin/members/:id/bonus`, `POST /api/admin/promo-codes`, `POST /api/admin/promotions`, `POST /api/admin/gta6/:id/approval`, `GET /api/admin/export.xlsx`, and booking/station status updates

The browser app is served by the same Express server. Opening `index.html` directly does not provide the API-backed booking experience.
