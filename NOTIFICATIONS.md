# Push Notifications

How a notification travels from the API to a locked phone, and every knob
that has to stay in sync between the two repos.

Source of truth for stored notifications is `src/prisma/contract.prisma`
(`Notification`, `DeviceToken`); the module lives in
`src/modules/notifications/`.

---

## 1. Architecture

```
booking / admin action
        │
        ▼
NotificationService.create()          ← persists the in-app notification row FIRST
        │
        ├─► detached pushToDevices()  ← never delays or fails the caller
                │
                ├─ load active DeviceToken rows for the recipient
                ├─ ExpoPushProvider.sendToDevice()  → Expo Push Service (ticket)
                ├─ ExpoPushProvider.checkReceipts() → FCM / APNs confirmation
                └─ deactivate tokens reported dead (DeviceNotRegistered)
```

Key properties:

- **History first, push second.** The `Notification` row is written before
  any push is attempted, so the in-app inbox is complete even when push
  fails.
- **Push is best-effort.** `pushToDevices` runs detached (`void …`) and
  catches everything; a booking must never fail because APNs hiccuped.
- **Ticket ≠ delivery.** A ticket only means *Expo accepted the message*.
  What FCM/APNs actually did comes back later as a **receipt**, which is
  the only signal that catches tokens that died after the send.

## 2. Data model

### `DeviceToken`

| Column | Notes |
|---|---|
| `token` | Expo push token (`ExponentPushToken[…]`), unique — upserted on register |
| `platform` | `ANDROID` \| `IOS` |
| `isActive` | `false` = opted out (sign-out, in-app toggle) or reported dead by Expo |
| `userId` | owner of the device |

Registration is idempotent: re-registering flips `isActive` back to `true`,
so signing in again on the same phone revives its row.

### `Notification`

| Column | Notes |
|---|---|
| `type` | contract valueSet `NotificationType`: `BOOKING_*`, `BOOKING_REMINDER`, `GENERAL` |
| `title`, `body` | identical to what the push shows |
| `data` | JSON — `type` + `notificationId` (+ booking keys) let the app route a tap |
| `isRead`, `readAt` | in-app inbox state, independent of push delivery |

## 3. Categories, channels and the sync contract

Android has no per-notification settings — it routes **entirely by the
channel in the payload**, and the channel IDs are chosen by the server and
mirrored by the app.

| Category | Android channel ID | Used by |
|---|---|---|
| `BOOKING` | `nature-vibe-booking-v1` | `BOOKING_CREATED/CONFIRMED/REJECTED/CANCELLED/COMPLETED` |
| `REMINDER` | `nature-vibe-reminder-v1` | `BOOKING_REMINDER` |
| `GENERAL` | `nature-vibe-general-v1` | `GENERAL`, admin pushes, test push |

iOS has no channels. Its counterpart, `UNNotificationCategory`, exists only
to attach action buttons — no notification uses actions today, so **no iOS
category is registered and none is sent**. When actions ship they must be
added in the same commit on both sides (app registration + payload).

Mapping lives in `src/modules/notifications/notification.constants.ts`
(`categoryForNotificationType`) and **must stay in sync** with
`nature-vibe-app/src/features/notifications/constants/notificationChannels.ts`.
There is no shared package — the IDs are duplicated on purpose and changing
one side without the other silently degrades delivery (the app would keep
re-creating old channels while pushes target new ones).

Rules that keep Android happy:

- **Never omit `channelId`.** Without it Expo routes to its own
  user-facing "Default" channel and the app's channel config is ignored.
- **The `-v1` suffix is load-bearing.** Android never updates an existing
  channel's settings (only its name and user-facing toggles), so a config
  change must ship as a *new* channel ID on both sides.
- **Channels are created at app cold start** (`ensureNotificationSetup`
  in `AppProviders`), not only when a token registration happens to run,
  so a push that arrives early still lands on a configured channel.
- The legacy `nature-vibe-default-v2` channel stays on devices; no message
  targets it anymore and Android cannot meaningfully delete it.

## 4. Send path (`expo-push.provider.ts`)

Per message:

1. `Expo.isExpoPushToken()` — a non-Expo token (e.g. raw FCM token from a
   bare build) is rejected up front as `invalid-token`.
2. Message is stamped with `sound: 'default'`, `priority: 'high'`
   (required to wake a dozing Android device) and the category's
   `channelId`.
3. One send attempt, plus **one delayed retry (1.5 s)** for transient
   ticket codes (`MessageRateExceeded`, `ProviderError`) and thrown
   transport errors. The SDK already retries HTTP 429 with backoff; a
   deterministic failure (bad payload, credentials) is *not* retried.
4. `DeviceNotRegistered` → `invalid-token` → the device row is
   deactivated immediately.

### Receipts (`checkReceipts`)

Accepted ticket IDs are polled for receipts twice — **3 s and 20 s** after
the send (Expo keeps receipts ~24 h, and they normally appear within
seconds):

- `status: 'ok'` → delivered to FCM/APNs, nothing to do.
- `DeviceNotRegistered` → the token died *after* the ticket (app
  uninstalled, APNs token rotated, permission revoked) → device row
  deactivated.
- any other receipt error → logged; the token is kept (the next ticket
  will tell us whether it is really dead).
- Receipt lookup is chunked (300 ids/request) and best-effort: a failed
  lookup aborts the check instead of failing the fan-out.

A missed detection is cheap — the next send for that token fails with
`DeviceNotRegistered` at ticket level anyway.

### Token hygiene summary

| Signal | Action |
|---|---|
| Not an Expo token | deactivate |
| Ticket `DeviceNotRegistered` | deactivate |
| Receipt `DeviceNotRegistered` | deactivate |
| Any other failure | keep token, log, try again next time |
| App sign-out / in-app toggle off | `PATCH /notifications/devices/unregister` → `isActive: false` |

## 5. App side (`nature-vibe-app`)

| Concern | Where |
|---|---|
| Channel creation, permission request | `src/features/notifications/services/notificationSetup.ts` |
| Channel ID constants | `src/features/notifications/constants/notificationChannels.ts` |
| Token registration / unregister | `src/features/notifications/services/deviceRegistration.ts` |
| Handler, cold-start registration, tap listeners | `src/providers/AppProviders.tsx` |
| Tap routing (`data.type` → screen) | `src/features/notifications/services/notificationNavigation.ts` |
| Build-time plugin config (icon, colour, default channel, iOS mode) | `app.config.ts` |

Behaviour:

- **Channels**: `HIGH` importance (heads-up banner), default sound,
  vibration `[0,250,250,250]`, lock-screen `PUBLIC`, badge allowed,
  `lightColor #D98F9B`. Do Not Disturb is deliberately **not** bypassed —
  the user's system settings always win. Re-running on every start
  replaces same-ID definitions, so nothing is duplicated.
- **Permissions**: `requestPermissionsAsync` with explicit iOS options
  (`alert` + `badge` + `sound`; no provisional, no critical alerts).
  Registration returns `null` when permission is denied, so no token is
  uploaded for a device that opted out; it retries on the next foreground.
- **iOS categories**: none registered on purpose — a category only
  matters when it carries action buttons, and none do. They ship together
  with the actions that need them (both repos, same commit).
- **Tap routing**: only `BOOKING_*` payloads navigate (to
  `BookingDetails`); anything else logs a warning and is ignored.

### Build-time config (`app.config.ts`)

```ts
[
  'expo-notifications',
  {
    icon: './assets/images/android-icon-monochrome.png', // alpha-only mask
    color: '#D98F9B',
    defaultChannel: 'nature-vibe-general-v1',            // fallback channel
    mode: isDevelopmentBuild ? 'development' : 'production',
  },
]
```

`mode` writes the iOS `aps-environment` entitlement and **must match the
signing profile**: `development` for local `expo run:*` and the EAS
`development` profile, `production` for `preview`/`production`. A mismatch
makes iOS token registration fail silently — the classic "works in dev,
no pushes on TestFlight" bug.

## 6. Setup requirements

### Both sides

- **New native build required** after any change here. `app.json`/
  `app.config.ts` plugin changes, channels and permissions are compiled
  into the binary — OTA (`eas update`) cannot apply them. Run
  `npx expo prebuild`-equivalent builds: `eas build --profile <profile>`
  (or `npx expo run:android|ios` locally).
- Keep the two `notificationChannels` files in lockstep (§3).

### API

- `EXPO_ACCESS_TOKEN` (optional but recommended) — raises Expo's push
  rate limits; without it pushes still work at the anonymous limit.
- `google-services.json` is already wired in the app; the API only talks
  to Expo, so no FCM server key is needed on the server.

### App / store accounts

- **Android (FCM)**: `google-services.json` present and valid (project
  `nature-vibe-263d4`, package `com.kaung_htet_zaw.naturevibe`). Nothing
  to rotate unless the Firebase project changes.
- **iOS (APNs)**: an Apple Push Notifications key/certificate must exist
  for the Expo project (`expo credentials` → *Configure APNs & FCM*).
  Expo's Push Service relays to APNs; the entitlement comes from `mode`
  above.

## 7. Device testing checklist

Real hardware only — simulators/emulators and Expo Go are not valid for
delivery tests.

**Setup**

- [ ] Fresh `eas build --profile production` (or dev build) installed on a
      real device, signed in.
- [ ] Android: app has notification permission (Settings → Apps → Nature
      Vibe → Notifications = allowed).
- [ ] iOS: Settings → Nature Vibe → Notifications shows banners/sounds/badges
      toggles (proof `aps-environment` matched the profile).

**Channels (Android)**

- [ ] Settings → Apps → Nature Vibe → Notification categories lists
      *Booking updates*, *Reminders*, *General* — each with sound +
      vibration on, and the legacy `nature-vibe-default-v2` channel
      present but unused.
- [ ] A booking push arrives as a **heads-up banner** with sound while the
      app is backgrounded.

**Delivery**

- [ ] Cold start → token registered (API log shows the register call) →
      test push from the app arrives.
- [ ] Booking created / confirmed / rejected / cancelled → customer device
      receives the push; in-app inbox row exists even if push is denied.
- [ ] Kill the app → push still arrives → tapping opens `BookingDetails`.
- [ ] Sign out → push for that user no longer arrives (token
      deactivated); sign back in → works again.

**OEM / OS behaviour (Android 10–16)**

- [ ] Xiaomi/MIUI, Samsung One UI, OPPO/ColorOS, Vivo/Funtouch, Pixel:
      heads-up banner + sound + lock-screen visibility for a `high`
      priority push.
- [ ] App not opened for days (battery optimisation on) → a push still
      arrives (doze exemption via `priority: 'high'`).
- [ ] Manufacturer "Auto-start"/"Background restricted" toggles **left at
      defaults** — document their effect rather than trying to override
      them.
- [ ] Do Not Disturb on → no banner/sound (expected: we do not bypass DND).

**iOS 16+**

- [ ] Permission prompt shows exactly alert/badge/sound options.
- [ ] Foreground, background and terminated states: banner + sound + badge.
- [ ] TestFlight/production build (not dev) registers a token and receives
      a push — this is what `mode: 'production'` protects.

**Failure paths**

- [ ] Uninstall the app → next send logs `DeviceNotRegistered` and the
      device row flips `isActive = false`.
- [ ] Deny notification permission → no token uploaded; no crash.

## 8. Known platform limitations

- **We cannot override OS/manufacturer settings.** Battery managers
  (MIUI, ColorOS, Funtouch), per-app notification switches, DND and
  low-power modes all sit above the app. `priority: 'high'` + a `HIGH`
  importance channel is the correct lever, not a guarantee on every OEM.
- **Receipts are not proof of display.** `status: 'ok'` means FCM/APNs
  accepted the message; whether the user saw it depends on their settings.
  Receipts can also take seconds to minutes, and are kept ~24 h.
- **No delivery for a device that never opens the app** — iOS requires the
  permission prompt to be answered; Android requires the permission grant
  (Android 13+).
- **OTA updates cannot change channels/plugins.** Anything in §5's
  build-time config needs a new binary.
- **Android cannot delete or update a channel's behaviour** after install
  — only its name and the user's toggles; that is why IDs are versioned.
- **No scheduled/quiet notifications** in V1 (no `scheduling`), no action
  buttons yet (so no iOS categories are registered), and no rich media —
  payloads stay `title`/`body`/`data`.
- **Foreground banners**: the in-app handler shows banner + list + sound;
  iOS foreground presentation options are whatever the OS grants.
