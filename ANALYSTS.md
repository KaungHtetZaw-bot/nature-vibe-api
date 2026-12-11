# Analysts — Feature Spec

A read-only **analyst** role plus an analytics/reporting API: how the salon is
performing over a date range, who is booking, which services sell, and how
utilised each stylist is — with CSV/JSON export.

> **Status: spec only.** Nothing described here exists in the codebase yet.
> `src/modules/` currently holds `booking`, `notifications`, `service`,
> `upload`. This document is the contract to build against; §11 is the
> implementation order. Companion document: [`BOOKING.md`](./BOOKING.md).

---

## 1. Overview

| | |
|---|---|
| **Who** | A new `analyst` role: read-only access to aggregates. No booking, customer or schedule writes. |
| **What** | `GET /analytics/*` (7 aggregate endpoints), `GET /reports/bookings` (export), role assignment endpoints for admins. |
| **Why** | Owner/manager questions ("how much did we make in November?", "is Alice fully booked?") currently need SQL or reading every booking by hand. |
| **Where** | New `src/modules/analytics/` in `nature-vibe-api`; role plumbing in `src/users/` and `src/auth/`. |
| **Non-goals** | See §10. |

Design principles carried over from the booking module:

1. **Server-derived numbers** — clients send a date range, never a metric.
2. **Read-only** — analytics never writes; a bug in a report cannot corrupt data.
3. **Empty is a valid answer** — an empty range returns zeros, not 404.
4. **Integer MMK** — every money value is `Int` MMK, exactly as `Booking.totalPrice`.
5. **Salon-local days** — a "day" is Asia/Yangon (UTC+6:30), the same clock
   `BookingAvailabilityService` uses (`SALON_OFFSET_MINUTES = 390`).

---

## 2. Roles & access control

### 2.1 The `analyst` role

`Role` rows are plain strings (`Role.name @unique`), so `analyst` needs no
schema change — only a row, created the same idempotent way
`registerCustomer` creates `customer`:

```ts
await tx.orm.public.Role.createAll([{ name: 'analyst' }], { onConflict: 'skip' });
```

The JWT already carries `roles: string[]`, and `RolesGuard` does an **any-of**
match against `@Roles(...)` — so `@Roles('analyst', 'admin')` admits both and
changes no guard code.

### 2.2 Permission matrix

| Endpoint | customer | staff | analyst | admin |
|---|:-:|:-:|:-:|:-:|
| `GET /analytics/*` (all 7) | ✗ 403 | ✗ 403 | ✔ | ✔ |
| `GET /reports/bookings` | ✗ 403 | ✗ 403 | ✔ | ✔ |
| `GET /bookings`, `GET /bookings/me` | ✔ (own) | ✔ | ✗ 403 | ✔ |
| `PATCH /bookings/:id/*` (confirm/reject/complete/cancel) | cancel own only | ✔ | ✗ 403 | ✔ |
| `GET/POST/DELETE /users/:id/roles` | ✗ 403 | ✗ 403 | ✗ 403 | ✔ |
| `GET /users` (admin list) | ✗ | ✗ | ✗ | ✔ |
| `GET /users/me`, `PATCH /users/me/profile` | ✔ | ✔ | ✔ | ✔ |
| `GET /notifications*` (own inbox) | ✔ | ✔ | ✔ | ✔ |

Read-only enforcement is **by omission**: analytics routes get
`@Roles('analyst', 'admin')`, and the analyst is simply never listed on a
mutation route. No new guard, no deny-list, no `if (role === 'analyst')`
branches in `BookingService`.

### 2.3 Role assignment (gap to close)

`UserService.ensureRole()` / `assignRole()` were folded into
`registerCustomer()` during the profile work, and **registering is
customer-only** — so today there is no way to make someone an analyst except
seeding. Spec adds two admin routes in `UserController`:

| Method & path | Roles | Body | Behaviour |
|---|---|---|---|
| `POST /users/:id/roles` | admin | `{ name: string }` | Idempotent connect. 404 unknown user, 400 unknown role name (must be one of `admin`, `staff`, `customer`, `analyst`), 409 if already held. |
| `DELETE /users/:id/roles` | admin | — | Idempotent disconnect. **409 if it would remove the caller's own last `admin` role** (lockout guard). 404 if the user has no such role. |

Rules:

- Never touches profile rows — `AnalystProfile` (§3) is created lazily by the
  profile upsert, exactly like the other roles.
- Self-targeting is allowed except for the last-admin rule; there is no
  super-admin concept.

### 2.4 `GET /users/me` shape for an analyst

`UserService.getMe()` maps roles → profile rows. Add the fourth branch:

```ts
...(roleNames.includes('analyst') ? { analyst: analystProfile } : {}),
```

```jsonc
// GET /users/me  (analyst)
{
  "id": 151, "username": "maya", "name": "Maya", "email": "maya@example.com",
  "roles": ["analyst"],
  "profiles": { "analyst": { "id": 1, "userId": 151, "title": "Salon Analyst", "department": "Operations" } }
}
```

`PATCH /users/me/profile` gains no new DTO fields — it reuses the existing
`position` / `department` pair (they are already on `UpdateProfileDto`) and
upserts `AnalystProfile` when the caller holds the role.

---

## 3. Data model

### 3.1 New model (`src/prisma/contract.prisma`)

```prisma
model AnalystProfile {
  id         Int      @id @default(autoincrement())
  userId     Int      @unique
  title      String?
  department String?

  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  createdAt  DateTime @default(now()) @onCreate(now())
  updatedAt  temporal.UpdatedAt
}
```

Plus on `User`:

```prisma
analystProfile AnalystProfile?
```

Mirrors `AdminProfile` (same nullable-descriptor columns, same `Cascade`).

### 3.2 Indexes

Existing indexes already cover the access paths:

| Table | Index | Serves |
|---|---|---|
| `Booking` | `[startsAt, endsAt]` | range scans |
| `Booking` | `[status]` | status filters |
| `Booking` | `[stylistId, startsAt]` | per-stylist series |
| `BookingItem` | `[serviceId]`, `[variantId]`, `[bookingId]` | popularity joins |

**Add one** in the same migration, because revenue/status series filter on both:

```prisma
@@index([status, startsAt])
```

### 3.3 Migration

Edit `contract.prisma` → `npm run contract:emit` → generate the migration the
same way as `migrations/app/20261209T1554_booking_schema_retarget/`
(`migration.ts`, `migration.json`, `ops.json` + a `migrations/snapshots/…`
contract snapshot; follow `prisma-8.md` §Workflow). Rollout is additive —
existing rows are untouched, and a fresh `npm run db:seed` creates the demo
analyst (§11.2).

---

## 4. Endpoints

All under `@Controller('analytics')` / `@Controller('reports')` with
`@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles('analyst', 'admin')`.
Module: `src/modules/analytics/analytics.module.ts` (imports nothing new —
it only reads `db`).

### 4.1 Common query contract

Every analytics endpoint accepts the same range, validated by one shared DTO
(`dto/range-query.dto.ts`):

| Param | Type | Default | Rules |
|---|---|---|---|
| `from` | `YYYY-MM-DD` | first day of the current salon month | `@Matches(/^\d{4}-\d{2}-\d{2}$/)`; inclusive |
| `to` | `YYYY-MM-DD` | today (salon-local) | same; **must be ≥ `from`**; **`to − from` ≤ 366 days** |

Both are **salon-local calendar days**, converted once at the edge:

```
lowerUtc = from 00:00 Asia/Yangon  →  from 00:00 − 390 min  (UTC)
upperUtc = (to + 1 day) 00: Asia/Yangon − 390 min            (UTC, exclusive)
```

so the range is the half-open interval `[lowerUtc, upperUtc)` compared
against `Booking.startsAt`. **Bookings are counted by `startsAt`**, never
`endsAt` — a booking spanning midnight lands on the day it *starts* and is
counted exactly once.

Optional filter accepted by several endpoints: `stylistId` (StylistProfile id,
`@IsPositive`, 404 if unknown — same wording as availability:
`Stylist not found`).

### 4.2 `GET /analytics/overview`

One request that answers "how are we doing?".

```jsonc
{
  "range": { "from": "2026-12-01", "to": "2026-12-31" },
  "bookings": {
    "total": 128,
    "byStatus": { "PENDING": 12, "CONFIRMED": 44, "COMPLETED": 58,
                  "CANCELLED": 9, "REJECTED": 5, "NO_SHOW": 0 }
  },
  "revenue":  { "totalMmk": 4860000, "currency": "MMK" },
  "customers": { "unique": 74, "new": 31, "returning": 43, "repeatRate": 0.581 },
  "bookingValue": { "avgMmk": 47647, "avgDurationMinutes": 54 },
  "cancellationRate": 0.109
}
```

Definitions — see §5.

### 4.3 `GET /analytics/revenue`

`groupBy=day|week|month` (default `day`; `@IsIn`), optional `stylistId`.

```jsonc
{
  "range": { "from": "2026-12-01", "to": "2026-12-31" },
  "groupBy": "day",
  "totalMmk": 4860000,
  "data": [
    { "key": "2026-12-01", "label": "Tue 01 Dec", "bookings": 6, "revenueMmk": 315000, "durationMinutes": 330 },
    { "key": "2026-12-02", "label": "Wed 02 Dec", "bookings": 0, "revenueMmk": 0,      "durationMinutes": 0 }
  ]
}
```

- **Zero-filled**: every day/week/month in the range appears, even with no
  bookings, so charts never have holes.
- `key` is stable and machine-parseable (`YYYY-MM-DD`, `YYYY-Www`, `YYYY-MM`);
  `label` is display-only (English, salon-local).
- `revenueMmk` counts only `CONFIRMED` + `COMPLETED` (§5.2).

### 4.4 `GET /analytics/bookings`

Volume by status over time — same shape as §4.3 but with a status breakdown:

```jsonc
{ "groupBy": "day", "data": [
    { "key": "2026-12-01", "label": "Tue 01 Dec",
      "total": 6, "byStatus": { "PENDING": 1, "CONFIRMED": 2, "COMPLETED": 3,
                                "CANCELLED": 0, "REJECTED": 0, "NO_SHOW": 0 } }
] }
```

### 4.5 `GET /analytics/stylists`

Ranked stylist performance. **All** stylists appear (zero-filled), sorted by
`revenueMmk` desc, then `name` asc — a stable order for dashboards.

```jsonc
{ "range": { "from": "2026-12-01", "to": "2026-12-31" },
  "data": [
    { "stylistId": 17, "name": "Alice", "avatar": null,
      "bookings": 41, "completed": 24, "cancelled": 5, "rejected": 2,
      "revenueMmk": 1740000, "bookedMinutes": 1860 },
    { "stylistId": 18, "name": "Bob", "avatar": null,
      "bookings": 0, "completed": 0, "cancelled": 0, "rejected": 0,
      "revenueMmk": 0, "bookedMinutes": 0 }
  ] }
```

`stylistId` is the **`StylistProfile.id`** (the `Booking.stylistId` FK), so it
round-trips into `GET /bookings?stylistId=…` unchanged.

### 4.6 `GET /analytics/services`

Popularity from `BookingItem` snapshots, grouped by `service` (default),
`variant`, or `category`.

```jsonc
{ "groupBy": "service", "data": [
    { "serviceId": 111, "name": "Classic Manicure", "category": "Nail",
      "timesBooked": 38, "revenueMmk": 456000, "avgDurationMinutes": 35 },
    { "serviceId": 112, "name": "Gel Manicure", "category": "Nail",
      "timesBooked": 12, "revenueMmk": 216000, "avgDurationMinutes": 45 }
] }
```

- Counts come from `BookingItem` (the snapshot), so a service renamed or
  repriced after the fact still reports the price **at booking time**.
- `variantId IS NULL` items roll up under the service itself.
- Services with zero bookings in the range are **omitted** here (unlike
  stylists) — a popularity chart with 60 zero rows is noise. `?includeZero=true`
  opts back in.
- `groupBy=category` joins `Service.categoryId → Category.name` and sums.

### 4.7 `GET /analytics/occupancy`

How full the chairs are. `stylistId` optional; omit it for salon-wide.

```jsonc
{ "range": { "from": "2026-12-01", "to": "2026-12-31" }, "stylistId": 17,
  "data": [
    { "key": "2026-12-01", "label": "Tue 01 Dec",
      "availableMinutes": 540, "bookedMinutes": 375, "utilizationPct": 69.4 },
    { "key": "2026-12-06", "label": "Sun 06 Dec",
      "availableMinutes": 0,   "bookedMinutes": 0,   "utilizationPct": null }
  ] }
```

- `availableMinutes` = opening hours for that weekday (`BusinessHour`) minus
  that stylist's `StylistTimeOff` overlapping the day; `0` on closed days.
- `bookedMinutes` = summed `Booking.totalDuration` for bookings whose
  `startsAt` falls in the day and whose status is **active or completed**
  (`PENDING`, `CONFIRMED`, `COMPLETED` — a pending booking still holds the chair).
- `utilizationPct = round(bookedMinutes / availableMinutes × 100, 1)`, `null`
  when `availableMinutes === 0`.
- Salon-wide: `bookedMinutes` is the sum across stylists, `availableMinutes` is
  `open minutes × number of active stylists`, so the ratio stays comparable.

### 4.8 `GET /analytics/customers`

Cohort behaviour, **aggregates only — no names, phones or emails** (an analyst
sees how many, not who).

```jsonc
{ "range": { "from": "2026-12-01", "to": "2026-12-31" },
  "customers": { "unique": 74, "new": 31, "returning": 43, "repeatRate": 0.581 },
  "topServiceForNewCustomers": { "serviceId": 111, "name": "Classic Manicure" } }
```

- **New** = first-ever `Booking.startsAt` for that `customerId` falls inside
  the range. **Returning** = `unique − new`. A customer with several bookings
  in the range is counted once.
- `repeatRate = returning / unique`, `0` when `unique === 0`.

### 4.9 `GET /reports/bookings` — export

Same guard, same range DTO, plus:

| Param | Type | Default | Rules |
|---|---|---|---|
| `format` | `csv` \| `json` | `csv` | `@IsIn(['csv','json'])` |
| `status` | `BookingStatus` | — | optional, same `@IsIn(BOOKING_STATUSES)` as `QueryBookingDto` |
| `stylistId` | int | — | optional, 404 if unknown |
| `limit` | int | — | CSV rows capped at **10_000** (`400` beyond); JSON paginates with `page`/`limit ≤ 100` |

**CSV** — `Content-Type: text/csv; charset=utf-8`,
`Content-Disposition: attachment; filename="bookings-2026-12-01_2026-12-31.csv"`,
UTF-8 (no BOM), CRLF line endings, RFC 4180 quoting (fields containing `"`,
`,` or a newline are wrapped and inner quotes doubled).

```
bookingCode,startsAtLocal,endsAtLocal,status,stylistName,customerName,serviceName,variantName,order,priceMmk,durationMinutes
VL-MXHOM6Q0-JV79,2026-12-10 16:30,2026-12-10 17:05,CONFIRMED,Alice,Dumy,Classic Manicure,,1,12000,35
```

One row per **booking item** (a two-item booking is two rows sharing a
`bookingCode`), sorted `startsAt` asc then `order` asc. Times are salon-local
`YYYY-MM-DD HH:MM`.

**PII rule:** export carries `customerName` (needed to act on the list) but
**never** `phone`, `email`, `address`, `dateOfBirth` or `gender` — for either
role.

**JSON** — `{ "range": {…}, "count": 812, "rows": [ …same objects… ] }`.

---

## 5. Business rules

### 5.1 Day bucketing (timezone)

`BusinessHour`, `TimeSlot` and the `from`/`to` strings are wall-clock;
`Booking.startsAt`/`endsAt` are UTC instants. Every conversion goes through
the salon offset, imported rather than re-declared:

```ts
import { SALON_OFFSET_MINUTES } from '../booking/booking-availability.service.js'; // 390
```

A booking at `2026-12-10T17:45:00Z` is **2026-12-11 00:15 salon-local** and
belongs to the December 11 bucket. Tests must pin this (§9).

### 5.2 What counts as revenue

| Status | Counted in `bookings.total` | Counted in `revenueMmk` |
|---|:-:|:-:|
| `PENDING` | ✔ | ✗ — not yet earned |
| `CONFIRMED` | ✔ | ✔ |
| `COMPLETED` | ✔ | ✔ |
| `CANCELLED` | ✔ | ✗ |
| `REJECTED` | ✔ | ✗ |
| `NO_SHOW` | ✔ | ✗ — never set in V1, listed for completeness |

Revenue = `SUM(BookingItem.price)` over qualifying bookings — the snapshot
price, so later catalogue edits never rewrite history. This is one constant in
`analytics.service.ts`:

```ts
const REVENUE_STATUSES = ['CONFIRMED', 'COMPLETED'] as const;
```

### 5.3 Derived metrics

| Metric | Formula | Zero-division |
|---|---|---|
| `cancellationRate` | `(CANCELLED + REJECTED) / bookings.total` | `0` if total `0` |
| `avgMmk` | `revenueMmk / count(CONFIRMED + COMPLETED)` — same denominator that produced it | `0` |
| `repeatRate` | `returning / unique` | `0` if `unique 0` |
| `utilizationPct` | `bookedMinutes / availableMinutes × 100` (1 dp) | `null` if available `0` |

All rates are raw numbers in `[0,1]` (not percent strings) — the client formats.

### 5.4 Empty and boundary behaviour

- Empty range → `200` with zeros / zero-filled series / empty `data` — **never**
  `404`, never `[]` where an object is specified.
- `from === to` is legal (a single day).
- A range entirely before the first booking behaves like an empty range.
- Unknown `stylistId` → `404 {"message":"Stylist not found"}` (matches
  `BookingAvailabilityService`).
- Analysts never see `customerNote`, `rejectionReason`, `cancellationReason` —
  free text can contain PII.

---

## 6. Flows

### F1 — Analyst opens the dashboard

```
1. POST /auth/login {email, password}            → 201 {accessToken, user:{roles:["analyst"]}}
2. GET  /users/me                                → profiles.analyst (title/department)
3. GET  /analytics/overview?from=2026-12-01&to=2026-12-31
4. GET  /analytics/revenue?groupBy=day           → chart series (zero-filled)
5. GET  /analytics/stylists                      → ranked list
6. GET  /analytics/occupancy?stylistId=17        → drill into one stylist
```

Every call carries `Authorization: Bearer <accessToken>`. Steps 3–6 are
independent and may run in parallel — no endpoint depends on another's output.

### F2 — Admin makes someone an analyst

```
1. Admin: POST /users {…}                        (existing registration is
                                                   customer-only, so the demo
                                                   analyst comes from db:seed,
                                                   or promote an existing user)
2. Admin: POST /users/:id/roles {name:"analyst"} → 201, idempotent connect
3. Analyst: POST /auth/login                     → JWT roles ["analyst"]
4. Analyst: GET /users/me                        → profiles.analyst present
5. Analyst: GET /analytics/overview              → 200
6. Analyst: GET /bookings                        → 403 (never granted)
7. Analyst: PATCH /bookings/31/confirm           → 403
```

Step 1 note: `POST /auth/register` deliberately creates customers only
(`registerCustomer` in `user.service.ts`). Promoting an existing account via
step 2 is the supported path for V1; a full admin "create user" endpoint is
out of scope (§10).

### F3 — Date-range drill-down

```
GET /analytics/revenue?from=2026-11-01&to=2026-11-30&groupBy=month
GET /analytics/revenue?from=2026-11-10&to=2026-11-16&groupBy=day     ← same rules, narrower window
GET /analytics/revenue?from=2026-11-10&to=2026-11-16&groupBy=day&stylistId=17
```

Narrowing never changes the definitions — only the window. Any range > 366
days is rejected up front so a client cannot ask for a decade of aggregates.

### F4 — Export

```
1. GET /reports/bookings?from=2026-12-01&to=2026-12-31&format=csv
   → 200 text/csv, Content-Disposition: attachment; filename="bookings-2026-12-01_2026-12-31.csv"
2. Same URL with format=json → 200 {range, count, rows}
3. Same URL as customer     → 403
```

The export is generated in the request; there is no export job table (§10).

### F5 — Read-only is enforced by the route table

```
analyst → POST   /bookings                → 403  (@Roles('customer'))
analyst → PATCH  /bookings/:id/confirm    → 403  (@Roles('admin','staff'))
analyst → GET    /bookings                → 403  (@Roles('admin','staff'))
analyst → DELETE /users                   → 403  (@Roles('admin'))
analyst → GET    /analytics/overview      → 200
analyst → PATCH  /users/me/profile        → 200  (own profile only — shared route)
```

No analytics handler writes to the database; a regression here would be caught
by the role matrix test in §9 rather than by code review.

---

## 7. Validation & errors

| Condition | Status | Message shape |
|---|:-:|---|
| Missing/expired access token | 401 | `{"message":"Unauthorized"}` (existing `JwtAuthGuard`) |
| Non-analyst, non-admin | 403 | `{"message":"Forbidden Resource"}` (existing `RolesGuard`) |
| `from`/`to` not `YYYY-MM-DD` | 400 | `["from must match YYYY-MM-DD pattern"]` |
| `from > to` | 400 | `["from must be on or before to"]` |
| Range > 366 days | 400 | `["range must not exceed 366 days"]` |
| Unknown `groupBy`/`format`/`status` | 400 | `[…] must be one of …` (`@IsIn`) |
| Unknown `stylistId` | 404 | `{"message":"Stylist not found"}` |
| CSV row cap exceeded | 400 | `["range too large to export: limit10000 rows"]` |
| Unknown `POST /users/:id/roles` name | 400 | `["role must be one of admin, staff, customer, analyst"]` |
| Role already held / removing own last admin | 409 | `{"message":"…"}` |

Error bodies keep the project's `{message, error, statusCode}` envelope —
`ValidationPipe` with `whitelist` already produces it.

---

## 8. Performance & safety

1. **Aggregate in SQL.** Use the ORM's `aggregate()` / `groupBy()` (both are
   supported — `orm-client.d.mts` exposes `groupBy().aggregate()` and
   `sum`/`avg`/`min`/`max`) instead of loading rows into JS. One query per
   section, never a loop over bookings.
2. **No N+1.** Stylist and service rankings are grouped queries joined to
   `User`/`Category` once, not `find → include` per row.
3. **Bounded work.** The 366-day cap plus `@@index([status, startsAt])` keeps
   every range scan index-covered at salon-scale data (10⁴–10⁵ bookings).
4. **Read-only.** Handlers take no `@Body()`; the only writes in the module
   would be none. (Export streams a string; no temp files.)
5. **No caching layer in V1.** Ranges are cheap; add `Cache-Control` later if
   dashboards prove hot.
6. **Money stays `Int`.** No floats in the data path; only percentages are
   rounded, and only at the response edge (`Number(x.toFixed(1))`).

---

## 9. Testing plan

Convention: **DB-backed e2e specs** (vitest + a live Postgres, as chosen for
the booking module — `vitest.config.e2e.ts`, `npm run test:e2e`).

**Role matrix** (one table-driven spec):

- analyst → every `GET /analytics/*` and `GET /reports/bookings` = 200
- analyst → `GET /bookings`, `PATCH /bookings/:id/confirm`, `DELETE /users` = 403
- customer/staff → every analytics route = 403
- admin → every analytics route = 200
- no token → 401

**Metrics correctness** (seed known rows, assert exact numbers):

- revenue includes `CONFIRMED`+`COMPLETED`, excludes `PENDING`/`CANCELLED`/`REJECTED`
- a booking with 2 items contributes both item prices, once
- **timezone**: booking at `2026-12-10T17:45:00Z` (Dec 11 00:15 local) lands in
  the Dec 11 bucket, and a `to=2026-12-10` range excludes it
- `startsAt`-based counting: a booking starting 23:50 local, ending 00:20 the
  next day, is counted once, on the start day
- zero-fill: a 7-day range with bookings only on day 1 returns 7 points
- `groupBy=week` keys are ISO weeks starting Monday; `month` keys are `YYYY-MM`
- new vs returning: first booking in range = new, second = returning
- occupancy: closed Sunday → `availableMinutes: 0`, `utilizationPct: null`;
  time-off subtracts from the denominator
- empty range → all zeros, `200`

**Validation**: bad date, `from > to`, 400-day range, unknown `groupBy`,
unknown stylist (404), CSV over the row cap.

**Export**: header row exact; row count = items in range; a customer named
`A, "B"` round-trips through quoting; no `phone`/`email` column appears;
`Content-Disposition` filename matches the range.

**Role endpoints**: grant analyst → analyst's next analytics call succeeds;
grant twice → 409; remove own last admin → 409; unknown role → 400.

---

## 10. Out of scope (V1)

- Payments, refunds, coupons, discounts — none exist in the booking module
  either; revenue is list price only.
- Forecasting, trends, anomaly detection, "best time to book" — arithmetic,
  not statistics.
- Per-customer drill-down, PII exports, or any analyst-visible contact data.
- Scheduled/queued exports, email delivery, export history.
- WebSocket or polling push of live metrics; dashboards poll like every other
  screen.
- Custom date presets beyond `from`/`to`, saved views, per-analyst dashboards.
- CSV formats other than the bookings export (customers, revenue, stylists).
- A `NO_SHOW` lifecycle (the status exists in the enum but nothing sets it).

---

## 11. Implementation checklist

Ordered so each step leaves the app compiling and testable.

**1. Contract & migration**
- [ ] `src/prisma/contract.prisma` — add `AnalystProfile`, `User.analystProfile`,
      `@@index([status, startsAt])` on `Booking`
- [ ] `npm run contract:emit`; generate `migrations/app/<ts>_analyst_role/`
      (+ snapshot) following `prisma-8.md`
- [ ] Apply, then `npm run db:seed` to confirm idempotency

**2. Seeds**
- [ ] `src/prisma/seeds/user-seeds.ts` — add a demo analyst
      (`analyst` role + `AnalystProfile {title, department}`, verified phone)
- [ ] `src/prisma/seeds/index.ts` — no change needed if the role row is created
      by `Role.createAll` in the seeder (it already resolves `Role` by name)

**3. Role plumbing**
- [ ] `src/users/user.service.ts` — `getMe()` analyst branch;
      `updateMeProfile()` `AnalystProfile` upsert (reuses `position`/`department`);
      `grantRole()` / `revokeRole()` with the last-admin lockout guard
- [ ] `src/users/user.controller.ts` — `POST /users/:id/roles`,
      `DELETE /users/:id/roles` behind `@Roles('admin')`
- [ ] `src/users/dto/` — `grant-role.dto.ts` (`{ name: IsIn([...]) }`)

**4. Analytics module**
- [ ] `src/modules/analytics/dto/range-query.dto.ts` (shared range + validation)
- [ ] `src/modules/analytics/dto/*.dto.ts` — `groupBy`, `format`, `status`,
      `stylistId`, `includeZero`, `limit`
- [ ] `src/modules/analytics/analytics.service.ts` — one method per endpoint
      (§4.2–4.8), `REVENUE_STATUSES`, salon-local bucketing helper
- [ ] `src/modules/analytics/reports.service.ts` — CSV builder (RFC 4180) +
      JSON export
- [ ] `src/modules/analytics/analytics.controller.ts` — routes + `@Roles`
- [ ] `src/modules/analytics/analytics.module.ts` — register in `app.module.ts`

**5. Verify**
- [ ] `npx tsc --noEmit` (clean, ignoring pre-existing `migrations/` errors)
- [ ] `npm run lint` (oxlint, clean)
- [ ] §9 e2e specs green

**6. App side** (`nature-vibe-app`, separate work)
- [ ] `features/analytics/` — API client, hooks, dashboard screen with
      day/week/month toggle and CSV share sheet; route
      `app/(main)/analytics.tsx`; gate the entry point on `roles.includes('analyst')`

---

## 12. Open questions

Decide before step 4; each is a one-line change if the answer flips:

1. **Should `staff` see analytics?** Spec says no (`@Roles('analyst','admin')`).
   Adding `'staff'` is one decorator line.
2. **Does `PENDING` count as booked for occupancy?** Spec says yes (it holds
   the chair). Counting only `CONFIRMED`+`COMPLETED` would drop it.
3. **Is `customerName` acceptable in the CSV?** Spec allows the name, forbids
   contact data. If an analyst should see no customer identity at all, drop
   the column and keep `customerProfileId`.
4. **Demo analyst credentials** for `db:seed` — follow the existing pattern
   (`analyst@example.com`, phone `+959…`, password ≥ 8 chars; note the seed
   passwords `hair123`/`nail123` are shorter than `LoginDto`'s `MinLength(8)`
   and cannot log in — see `BOOKING.md` follow-ups).
