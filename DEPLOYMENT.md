# Deploying `nature-vibe-api` on Render

This guide takes the API from your local machine to a live URL the mobile app can use.
Everything marked *(verified)* was tested against a real (local) database or the Render docs — not assumed.

**Files involved**

| File | Status | Purpose |
| --- | --- | --- |
| `render.yaml` | new | Render Blueprint: creates the web service + Postgres + env wiring |
| `DEPLOYMENT.md` | new | this guide |
| `.env` | local only | gitignored *(verified)* — never pushed; Render env vars replace it |
| `ANALYSTS.md` | **untracked** | commit it before deploying — Render only builds committed files |

---

## 1. What gets created

```
Render Blueprint (render.yaml)
├── web service  "nature-vibe-api"   runtime: node, region: singapore, plan: free
│     build: npm ci --include=dev && npm run build
│     start: npx prisma db migrate && node dist/main
│     health check: GET /  → "Hello World!"
└── database    "nature-vibe-db"     Postgres, same region → DATABASE_URL wired automatically
```

Keep the service and the database in the **same region** (both set to `singapore` in
`render.yaml`, the closest region to Myanmar). `fromDatabase` resolves to Render's
**internal URL**, which only works within one region *(verified — Render docs)*.

## 2. Deploy (recommended: Blueprint)

1. Commit and push the repo (at minimum `render.yaml` + `DEPLOYMENT.md`).
2. Render Dashboard → **New → Blueprint** → connect the GitHub repo.
3. Render detects `render.yaml` → shows the service + database it will create → **Apply**.
4. First deploy runs (~3-5 min). Watch **Logs**.
5. When live: `https://nature-vibe-api.onrender.com` (Settings → Domains shows the exact URL).

Manual alternative: create the Postgres first, then a Web Service from the repo, and fill
the env-var table in §3 by hand using the DB's **Connect → Internal URL**.

## 3. Environment variables

`render.yaml` sets these automatically. If you deploy manually, set them yourself:

| Variable | Source | Notes |
| --- | --- | --- |
| `DATABASE_URL` | auto → internal Postgres URL | same region required; **not** the external URL |
| `JWT_SECRET` | Render-generated | differs from your local `.env` → dev tokens are invalid on prod (expected) |
| `JWT_REFRESH_SECRET` | Render-generated | must differ from `JWT_SECRET` ✓ |
| `OTP_SECRET` | Render-generated | runtime **throws** if < 32 chars |
| `JWT_EXPIRES_IN` | `15m` | matches local |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | matches local |
| `PORT` | Render-provided | `main.ts` already reads `process.env.PORT ?? 3000` ✓ |
| `EXPO_ACCESS_TOKEN` | optional, set in Dashboard | raises Expo push rate limits; push works without it |

Your local `.env` is **not** used on Render (it is gitignored and the repo has no `.env`).

## 4. What a deploy does *(verified locally)*

1. **Build:** `npm ci --include=dev && npm run build`
   - `--include=dev` is deliberate: `nest build` and the `prisma` CLI are devDependencies,
     and `NODE_ENV=production` must not strip them.
   - `npm run build` → `nest build` → `dist/main.js` *(verified: build passes, correct entry for `node dist/main`)*.
2. **Start:** `npx prisma db migrate && node dist/main`
   - `prisma db migrate` replays all 14 migration packages in **one transaction** and is a
     **no-op when up to date**. *(verified: ran against an empty database → full schema at
     marker `8fe6879…`; second run clean; `prisma migration status` → all `applied`.)*
   - A failing migration rolls the whole run back and fails the deploy — the previous
     version keeps serving (zero downtime).
   - Only runs when an instance boots → needs **one** instance (the default). If you scale
     to `numInstances > 1` or upgrade to a paid plan, move it to `preDeployCommand`
     (runs exactly once per deploy, before the new version goes live).
3. **Health check:** `GET /` → `200` `Hello World!` (AppController).

*(verified end-to-end: `npx prisma db migrate && node dist/main` run exactly as above →
migrate reaches marker `8fe6879…`, Nest boots with the full route table, `GET /` → `200`,
`GET /bookings` → `401` (auth guard), `GET /notifications` → `401`.)*

Node is pinned to **22** via `NODE_VERSION` (Render checks `NODE_VERSION` first). Needed
because the code uses import attributes (`with { type: 'json' }` in `src/prisma/db.ts`),
which require Node ≥ 18.20 / 20.10.

## 5. First deploy: run the seed once

The database starts empty — no roles, admin account, services or schedules. Seeds are
idempotent (upserts / `onConflict: skip`; **passwords are never overwritten**), but they do
reset seeded users' *display names*, so run it **once**, not on every deploy.

From the Render Dashboard → web service → **Shell**:

```bash
echo ${#DATABASE_URL}      # > 0 means the env var is present in the shell
npm run db:seed
```

If the shell reports `0`, prefix the command with the internal URL from the DB's
**Connect** menu: `DATABASE_URL="postgresql://…" npm run db:seed`.

Alternative: uncomment `initialDeployHook: npm run db:seed` in `render.yaml` — it runs
automatically after the **first** successful deploy.

**Seeded accounts**

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `admin123` | admin |
| `hair-stylish` | `hair123` | staff ⚠ **< 8 chars → login is rejected** (known issue, see §8) |
| `nail-stylish` | `nail123` | staff ⚠ same |
| `customer1` | `admin123` | customer |
| `customer2` / `customer3` / `customer4` | `password` | customer |

## 6. Point the mobile app at it

In `nature-vibe-app/.env`:

```
EXPO_PUBLIC_API_URL=https://nature-vibe-api.onrender.com
```

- **No trailing slash, no `/api` path** — the value is used directly as the axios
  `baseURL` (`src/lib/api/client.ts`), and API routes are root-level (`/bookings`, …).
- Restart Metro / rebuild the dev client after changing it.

## 7. Free-plan caveats (costs)

- **Web service sleeps** after ~15 min without traffic → the first request takes 30-60 s
  (cold start). Device-token registration on cold start is already handled
  (`AppProviders.tsx`, failures are logged). Upgrade to `0.5c-512mb` for always-on.
- ⚠ **Free Postgres is deleted 30 days after creation** (not after idleness — Render docs).
  Fine for a demo; for real data change `databases.plan` in `render.yaml` to a paid plan
  (e.g. `0.5c-1g`) and **Sync** the blueprint — data is preserved when you upgrade.
- Free web services get 750 h/month.

## 8. Known limitations / follow-ups

- **Image uploads:** set `IMAGEKIT_PRIVATE_KEY` in Render to store avatars and service
  images in ImageKit. Without it, the API intentionally falls back to local storage for
  development; Render's local filesystem is ephemeral and uploaded files will be lost on
  redeploy.
- **No CORS setup.** There is no `enableCors()` — fine for the React Native app (native
  fetch/XHR ignores CORS). Add it before ever running the app on web or a browser.
- **Staff seed passwords are < 8 characters** (`hair123`, `nail123`) so staff cannot log
  in — the login DTO enforces `MinLength(8)`. Fix in `user-seeds.ts` (or reset via SQL).
- **Push notifications** need a device token registered against the *production* API —
  pointing the app at Render (§6) is what makes registration land in the prod DB.
  `EXPO_ACCESS_TOKEN` is optional but recommended.
- `ANALYSTS.md` (analyst-role spec) is not implemented and currently untracked.

## 9. Smoke test

```bash
BASE=https://nature-vibe-api.onrender.com

# 1. health
curl -i "$BASE/"

# 2. register a customer (use fresh values — duplicates return 409)
curl -i -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"name":"Deploy Test","phone":"+959421234567","email":"deploy@example.com",
       "username":"deploytest","password":"deploytest123"}'

# 3. login — email OR phone both work
TOKEN=$(curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"deploy@example.com","password":"deploytest123"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')

# 4. authenticated calls
curl -s "$BASE/auth/me"      -H "Authorization: Bearer $TOKEN"
curl -s "$BASE/bookings/me"  -H "Authorization: Bearer $TOKEN"
curl -s "$BASE/notifications/unread-count" -H "Authorization: Bearer $TOKEN"

# 5. admin bookings panel — static page served by this same service
curl -i "$BASE/admin/"
```

Expected: `200` on `/`, `201` register, `201` login, profile JSON from `/auth/me`.
(`register` → 201 with a `profiles.customer` row; login → `{ accessToken, refreshToken }`.)
`/admin/` → `200` HTML: the bookings panel (sign in with an admin/staff
account — see `BOOKING.md` §10). It has no data of its own; every call it
makes needs a JWT.

## 10. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Start fails: `getaddrinfo … render-internal.com` | Service and DB in different regions, or `DATABASE_URL` was overwritten with the external URL. Same region + internal URL. |
| Start fails: `CLI.CONSENT_REQUIRED` during migrate | A pending migration would transform/lose data and needs an answer. Run `npx prisma db migrate` locally against a copy and answer with the flags it prints, then push. |
| Start fails: `MIGRATION.MARKER_MISMATCH` / hash mismatch | A migration file was edited after being emitted. Re-emit: `node migrations/app/<dir>/migration.ts`, commit, redeploy. Never hand-edit `ops.json`/`migration.json`. |
| `OTP_SECRET must be at least 32 characters` | `OTP_SECRET` missing/short in the service env vars. |
| Connect from your laptop fails with an SSL error | External connections require TLS: append `?sslmode=require` to the **external** URL. Note the current driver treats `require` as `verify-full` (certificates are verified) — if verification fails, use `?uselibpqcompat=true&sslmode=require` instead. **Never** add `sslmode` to the **internal** URL: internal TLS uses self-signed certs, which fail verification, and the internal URL works plaintext anyway. |
| `SECURITY WARNING: The SSL modes 'prefer'…` appears in the logs | Harmless advisory from `pg-connection-string` — it prints on every boot (locally too). No action needed. |
| 404 on `/uploads/...` after a redeploy | Expected — uploads are ephemeral (§8). |
| Deploy hangs / health check fails | Check **Logs**; if the DB is on the free plan and expired, the database itself must be resumed/recreated (§7). |
| Blueprint changes don't apply | Edit `render.yaml` → Dashboard → **Blueprint → Sync**. |
