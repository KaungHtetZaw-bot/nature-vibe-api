# Booking System

V1 of the salon booking module: customers request time slots with a stylist,
staff confirm or reject them, and availability is computed from real schedule
data. No payments, coupons, reviews, recurring bookings or reminder
scheduler — those are explicitly out of scope for V1.

Source of truth for the schema is `src/prisma/contract.prisma`; the module
lives in `src/modules/booking/`.

---

## 1. Data model

### `Booking`

| Column | Notes |
|---|---|
| `id`, `bookingCode` | `bookingCode` is unique and human-readable (`VL-XXXXXXXX-XXXX`), shown in notifications |
| `customerId` | FK → **`CustomerProfile.id`** — never `User.id` |
| `stylistId` | FK → **`StylistProfile.id`** — never `User.id` |
| `startsAt`, `endsAt` | UTC instants; `endsAt` is always server-derived |
| `totalPrice`, `totalDuration` | integer **MMK** and minutes, both server-derived from the items |
| `status` | see §2 |
| `customerNote` | optional note from the customer |
| `rejectionReason` | set by `PATCH /:id/reject` |
| `cancellationReason` | optional, set by `PATCH /:id/cancel` |

Indexes: `[customerId, createdAt]`, `[stylistId, startsAt]`,
`[startsAt, endsAt]`, `[status]`.

### `BookingItem`

A snapshot of what was booked, so later price/service edits never rewrite
history:

- `serviceId`, `variantId` (nullable — the service itself when no variant)
- `serviceName`, `variantName` — copied at creation
- `price` — integer MMK, from the variant when one was chosen, otherwise the
  service base price
- `durationMinutes` — same source
- `order` — 1-based execution order, items run back-to-back from `startsAt`

### Schedule tables

| Table | Role |
|---|---|
| `BusinessHour` | per weekday: `openTime`, `closeTime`, `isClosed` (wall-clock) |
| `TimeSlot` | the 15-minute booking grid (wall-clock `startTime`, `isActive`) |
| `StylistTimeOff` | per-stylist absence, `startsAt`/`endsAt` as UTC instants |

Seeded by `src/prisma/seeds/schedule-seeds.ts` (wired into `seeds/index.ts`,
idempotent): **Mon–Sat 09:00–18:00, Sunday closed**, 36 slots from `09:00`
to `17:45` every 15 minutes.

---

## 2. Statuses and transitions

Six values (contract valueSet `BookingStatus`):

```
PENDING → CONFIRMED | REJECTED | CANCELLED
CONFIRMED → COMPLETED | CANCELLED
COMPLETED, CANCELLED, REJECTED, NO_SHOW → (terminal)
```

- `NO_SHOW` predates `REJECTED`: kept in the enum so old rows stay valid, but
  V1 never sets it.
- `PENDING` and `CONFIRMED` are the **active** statuses — they occupy the
  stylist's time and block competing bookings.
- Only `PENDING`/`CONFIRMED` are cancellable (no deadline policy in V1).

Enforced in `src/modules/booking/booking-status.ts` and re-checked inside the
transition transaction (`A ${status} booking cannot become ${to}` → 409).

---

## 3. API

All routes are under `/bookings`, guarded by `JwtAuthGuard` + `RolesGuard`.
There is no anonymous access — even availability requires a token.

| Method & path | Roles | Purpose |
|---|---|---|
| `POST /bookings` | customer | create a booking (starts `PENDING`) |
| `GET /bookings/me` | customer | own bookings, paginated |
| `GET /bookings` | admin, staff | list with filters `status`, `stylistId`, `customerId`, `from`, `to`, `page`, `limit` |
| `GET /bookings/:id` | owner or staff | booking detail |
| `GET /bookings/availability` | any signed-in user | free start times (§5) |
| `PATCH /bookings/:id/confirm` | admin, staff | `PENDING → CONFIRMED` |
| `PATCH /bookings/:id/reject` | admin, staff | `PENDING → REJECTED`, body `{ reason }` (required, ≤500) |
| `PATCH /bookings/:id/cancel` | owner or admin/staff | `PENDING/CONFIRMED → CANCELLED`, body `{ cancellationReason? }` |
| `PATCH /bookings/:id/complete` | admin, staff | `CONFIRMED → COMPLETED` |

Field names follow the contract exactly: `stylistId`, `startsAt`, `endsAt`,
`customerNote`, `rejectionReason`, `cancellationReason`, `order`, `price`,
`totalDuration`. Legacy payloads (`staffId`, `startAt`, `notes`) are rejected
with 400 `property … should not exist`.

---

## 4. Creating a booking

`POST /bookings` — body:

```json
{
  "stylistId": 1,
  "startsAt": "2026-12-18T02:30:00.000Z",
  "items": [{ "serviceId": 51, "variantId": 24 }, { "serviceId": 59 }],
  "customerNote": "Please use a natural color."
}
```

Validation, in order (`booking.service.ts → create`):

1. The caller has a `CustomerProfile` (403 otherwise).
2. Items are unique, active and bookable (400 otherwise).
3. Variant, when given, must belong to its service and be active (400).
4. **Price, duration and `endsAt` are computed on the server** from the
   service/variant rows — the client never sends them. Items are laid out
   back-to-back from `startsAt` to derive `endsAt`, `totalDuration`,
   `totalPrice` and each item's `price`.
5. The day must be open (`BusinessHour.isClosed` → 400 "The salon is closed
   on that day") and the whole span must fit inside opening hours (400).
6. The span must not overlap any `StylistTimeOff` (409).

### Conflict rule and concurrency

Two bookings conflict when their intervals share any instant:

```
existing.startsAt < requestedEnd && existing.endsAt > requestedStart
```

Only `PENDING` and `CONFIRMED` bookings count; adjacent bookings
(`endsAt == startsAt`) do **not** conflict.

The race is closed with a real DB transaction, not just the check:

```ts
db.transaction(async (tx) => {
  // 1. lock the stylist row alone (locks cannot be combined with .include())
  await tx.StylistProfile.whereUnique({ id }).forNoKeyUpdate();
  // 2. re-read with relations, re-assert stylist/business-hours/time-off
  // 3. conflict query against ACTIVE_BOOKING_STATUSES → 409
  // 4. insert booking + items
}, { isolationLevel: 'ReadCommitted', timeout: 15_000 })
```

Because every creator serializes on the stylist row, N concurrent requests for
the same slot produce exactly one 201 and N−1 409s. Verified with 6 parallel
identical requests: 1 row created.

Notifications are sent **after** the transaction commits (see §6).

---

## 5. Availability

`GET /bookings/availability?date=YYYY-MM-DD&stylistId=1&serviceId=51&serviceId=59&variantId=24&variantId=0`

- `serviceId` and `variantId` are **repeated keys**, positionally paired
  (axios's default `serviceId[0]=1` shape is not accepted). A `variantId` of
  `0` means "the service itself, no variant" (`@Min(0)`).
- `variantId` is optional: omit it entirely and durations come from the
  services alone.
- The duration used to fit slots is resolved **server-side** from those rows
  (`resolveDuration`), never taken from the query.

Response:

```json
{ "date": "2026-12-18", "stylistId": 1, "durationMinutes": 45,
  "availableSlots": ["09:00", "09:15", "09:30"] }
```

Algorithm (`booking-availability.service.ts`):

1. Look up the stylist (404 if unknown); read that weekday's `BusinessHour`
   and the stylist's `StylistTimeOff`.
2. If the day is closed → `availableSlots: []`.
3. Walk the 15-minute grid from open to close; for each candidate start,
   compute `endsAt = start + durationMinutes` and keep it when:
   - it fits within opening hours,
   - it overlaps no time off,
   - it overlaps no `PENDING`/`CONFIRMED` booking for that stylist.
4. Return salon-local `"HH:MM"` strings only — no dates, no UTC.

This endpoint is a best-effort view for the picker; the authoritative conflict
check happens inside the create transaction (§4).

---

## 6. Timezone handling

Two clocks coexist:

- **Wall-clock (salon local, Asia/Yangon, UTC+6:30):** `BusinessHour`,
  `TimeSlot`, and the `date`/`availableSlots` values of the availability
  endpoint.
- **UTC instants:** `Booking.startsAt/endsAt`, `StylistTimeOff`.

The bridge is `SALON_OFFSET_MINUTES = 390` in
`booking-availability.service.ts`; the mobile app mirrors it in
`nature-vibe-app/src/lib/salonTime.ts` (converts a picked `date` + `HH:MM`
slot to an ISO instant before `POST /bookings`, and converts back for
display).

---

## 7. Notifications

Sent via `safeNotify()` **after** the booking/transition commits, and wrapped
in try/catch: a failed push is logged as a warning and **never** rolls back
or fails the request.

| Event | Type | Recipient |
|---|---|---|
| booking created | `BOOKING_CREATED` | customer |
| confirmed | `BOOKING_CONFIRMED` | customer |
| rejected | `BOOKING_REJECTED` | customer |
| cancelled | `BOOKING_CANCELLED` | customer |

`data` payload: `{ bookingId, bookingCode, screen: "BookingDetails" }` — the
app's push tap-handler routes on `screen`, so booking pushes open the detail
screen. `BOOKING_COMPLETED` and `BOOKING_REMINDER` exist in the enum but are
not sent in V1.

---

## 8. Mobile app counterpart

| Concern | Where |
|---|---|
| API calls + types | `nature-vibe-app/src/features/booking/services/bookingApi.ts` (hand-built query strings for the repeated keys) |
| Hooks | `features/booking/hooks/useBookingQueries.ts` |
| Create flow (stylist → date → slots → confirm) | `features/booking/screens/CreateBookingScreen.tsx` |
| Detail screen | `app/(main)/booking-details/[bookingId].tsx` |
| UTC+6:30 helpers | `lib/salonTime.ts` |
| Price display | `lib/format.ts` → `12,000 Ks` (integer MMK) |

---

## 9. Verified behaviour

Exercised against the running API (seed data: stylists Alice=1/Bob=2,
services 51–60):

- create → 201 `PENDING`, snapshots/`totalPrice`/`totalDuration`/`endsAt`
  correct, items ordered
- 6 parallel identical creates → 1×201, 5×409, exactly 1 row
- overlapping → 409, adjacent → allowed, other stylist → allowed
- closed day → 400, outside opening hours → 400, time-off overlap → 409
- confirm/reject/complete by customer → 403; cancel by non-owner → 403;
  illegal transitions → 409
- availability: 45/35/75/65 min durations from paired service+variant lists,
  mismatched pair → 400, negative `variantId` → 400, Sunday → 0 slots,
  unknown stylist → 404, unknown service → 400
- legacy payload (`staffId`/`startAt`/`notes`) → 400
- notifications land with `screen: "BookingDetails"`; a failing push does not
  fail the booking

---

## 10. Admin panel (`/admin`)

A dependency-free bookings panel for admin/staff accounts, served by the API
itself — no build step, no extra deploy, no new package.

| File | Role |
|---|---|
| `admin/index.html` | markup: sign-in, list, detail + reject dialogs |
| `admin/admin.css` | styles: botanical palette, rows collapse to cards ≤900px |
| `admin/app.js` | vanilla ES2020: session, list/filters/pagination, confirm/reject |
| `src/app.module.ts` | second `ServeStaticModule` (`rootPath ./admin`, `serveRoot /admin`) |

### What it does

- **Sign in** with `POST /auth/login` (email + password). Customer accounts
  get an access-warning banner — and would be `403` by `@Roles('admin','staff')`
  anyway, so the server, not the page, is the gate.
- **List** `GET /bookings?page&limit&status` with status chips (All / Pending /
  Confirmed / Completed / Cancelled / Rejected), result count and pagination.
- **Detail dialog**: line items, customer note, rejection/cancellation
  reasons, price and duration — opened by clicking a row (keyboard: Enter/Space).
- **Confirm** `PATCH /bookings/:id/confirm` and **Reject**
  `PATCH /bookings/:id/reject` — both offered only while status is `PENDING`
  (the API only allows that transition), inline on the row and in the dialog.
  Reject requires a reason (≤500 chars, live counter, submit disabled while
  empty); success toasts and reloads the list.
- **Session**: stored in `localStorage`, one silent `POST /auth/refresh`
  retry on `401` (merging into the *live* session so a rotated refresh token
  is never written back — the API revokes on reuse), `POST /auth/logout` on
  sign out, session restored on reload.

### Security and delivery

- The HTML/JS/CSS is public but **contains no data**: every call carries a
  Bearer token, so only admin/staff credentials can read or change anything.
- Served from the same Render service at `https://<service>/admin/` — no
  environment variables, no CORS (same origin).
- `Content-Security-Policy` meta (self-only script/style/connect), plus
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
  `noindex`. API data is inserted with `esc()` (HTML-escaped) everywhere.

### Verified

Against the live API with curl: `/auth/login|refresh|me`, `GET /bookings`
(`{data, meta}`), reject `400` on an empty reason, `404` on an unknown id,
`401` on a bad token.

In a browser, against a contract-identical local double: wrong-password
error, customer-role warning, list rendering (codes, `12,000 Ks` integer MMK
prices, status badges, local-time dates), detail dialog with items/notes,
reject (empty → submit disabled, filled → row flips to Rejected + toast),
confirm, status filters and the empty state, pagination, sign-out, session
restore across reload, and the `401 → refresh → retry` path (exactly one
refresh call, one `401`).
