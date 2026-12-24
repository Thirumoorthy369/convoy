# 03 — Application Flow: Convoy

Mermaid diagrams render in GitHub, VS Code (Markdown Preview Mermaid), and most doc tools.

## 1. Navigation map

```mermaid
flowchart TD
  L[Launch] --> SP[Splash: load theme, session, consent version]
  SP -->|no session| PUB[Public Landing Dashboard]
  SP -->|session, 2FA missing| OTP2[Login OTP screen]
  SP -->|session + 2FA ok| HOME[Home: My Trips]
  PUB --> SU[Sign up]
  PUB --> LI[Log in]
  PUB --> PP[Privacy Policy]
  PUB --> TC[Terms]
  PUB --> DEMO[Interactive demo map]
  SU --> CONS[Consent: Terms + Privacy]
  CONS --> SOTP[Verify email OTP]
  SOTP --> ONB[Onboarding: profile + permissions primer]
  LI --> OTP2
  OTP2 --> HOME
  ONB --> HOME
  HOME --> CT[Create trip]
  HOME --> JT[Join trip: code / link]
  HOME --> TRIP[Trip screen]
  TRIP --> MAP[Live map tab]
  TRIP --> MEM[Members tab]
  TRIP --> RP[Rally points tab]
  TRIP --> ALR[Alerts / SOS tab]
  TRIP --> SET[Trip settings]
  HOME --> HIST[History + replay]
  HOME --> PRF[Profile + Settings]
  PRF --> THEME[Theme]
  PRF --> PRIV[Privacy controls]
  PRF --> SESS[Devices and sessions]
  PRF --> LEG[Legal]
  PRF --> DEL[Delete account / Export data]
```

Route guard rule (single source of truth): `no session → (public)`, `session && !twofa → (auth)/otp`, `session && twofa && !consent_current → (auth)/consent`, else `(app)`.

## 2. First launch → sign-up

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant S as Supabase Auth
  participant F as Edge fn otp-send/verify
  participant M as SMTP
  U->>A: Open app (first time)
  A->>U: Public Landing Dashboard
  U->>A: Tap Sign up
  A->>U: Form (name, email, password) + CAPTCHA + consent checkboxes
  U->>A: Submit
  A->>S: signUp(email, password) (unconfirmed)
  A->>F: otp-send(purpose=signup)
  F->>M: Send 6-digit code
  M-->>U: Email
  U->>A: Enter code
  A->>F: otp-verify
  F-->>A: ok (email confirmed, consent recorded)
  A->>U: Onboarding (profile, location primer)
```
Edge cases: email already registered → same neutral message, send "someone tried to register" email; OTP expired → resend (cooldown 60 s); app killed mid-OTP → resume at OTP screen from stored pending state.

## 3. Login with two-factor

```mermaid
flowchart TD
  A[Enter email + password] --> B{CAPTCHA required?}
  B -->|after 3 failures| C[Turnstile]
  B -->|no| D[signInWithPassword]
  C --> D
  D -->|fail| E[Generic error + attempt/backoff]
  D -->|ok, AAL1 session| F{Trusted device token valid?}
  F -->|yes| G[Skip OTP: refreshSession → twofa=true]
  F -->|no| H[otp-send purpose=login]
  H --> I[OTP screen: 6 boxes, timer 10:00, resend 60s]
  I -->|correct| J[session_2fa row → refreshSession]
  I -->|wrong x5| K[Challenge locked → back to login]
  J --> L{Trust this device 30 days?}
  L --> M[Home]
  G --> M
```
Hard rule: while `twofa` claim is absent, every protected table returns zero rows / denies writes (RLS).

## 4. Forgot password
Email → neutral confirmation → OTP (purpose=reset) → new password (breach check) → all sessions + trusted devices revoked → notification email → login flow.

## 5. Create trip and invite

```mermaid
flowchart LR
  A[Create trip form] --> B[Name, destination pin, start time, sharing rules]
  B --> C[Trip created: status=planned]
  C --> D[Invite sheet: code, link, QR, share]
  D --> E[Members join]
  E --> F[Owner taps Start trip: status=active]
  F --> G[Location permission + background disclosure]
  G --> H[Live map]
  H --> I[Owner/co-leader End trip]
  I --> J[status=ended: sharing stops, summary shown]
```
Join flow: tap link → (not installed → store) → app → guard → sign-up/login if needed → `trip-join` → confirmation → trip. Errors: `INVITE_INVALID` (expired/revoked/unknown — identical message), `TRIP_FULL`, already member (open trip), banned (generic invalid).

## 6. Live trip (active)
- On Start: foreground service notification "Convoy is sharing your location in <trip>" with Pause / Stop actions.
- Per sample: Broadcast → UI updates; throttled DB upserts; SQLite breadcrumbs.
- Map controls: follow me, fit all, recenter on member (tap roster), layers (light/dark style auto).
- Roster states: Live (green), Slow signal (amber, > 30 s), Offline (grey, > 120 s, shows last seen), Hidden (ghost), Stopped.
- Status chips: OK / Stopping / Need help / Low fuel.

## 7. Rally point flow
Long-press map or tap "+ Rally" → type + label → confirm → insert → push to members → members see banner "Meet at Fuel stop — 2.1 km" → "I'm here" check-ins → rally auto-expires after 6 h or on trip end.

## 8. Alerts
```mermaid
stateDiagram-v2
  [*] --> Normal
  Normal --> Warning: distance > threshold
  Warning --> Alerted: sustained > N sec
  Warning --> Normal: back in range
  Alerted --> Normal: back in range (resolved alert)
  Alerted --> Alerted: re-alert only after 5 min cooldown
```
Signal-lost: no update 120 s → badge; 300 s → alert to leader once.

## 9. SOS
Hold SOS button 2 s (haptic progress ring) → 5 s undo banner → insert `sos_events` → push high priority → recipients see full-screen alert (sender, position, battery) with Navigate / Call (opens dialer, no auto-call) / Acknowledge → sender can mark Resolved. Offline sender: SOS queued first priority, retried every 10 s, UI shows "Sending…" with fallback prompt to call emergency services.

## 10. Offline handling
```mermaid
flowchart TD
  P[Location sample] --> Q[Write to SQLite queue with seq]
  Q --> R{Online?}
  R -->|yes| S[Flush oldest-first in batches]
  R -->|no| T[Keep; show Offline badge]
  S -->|HTTP 2xx| U[Delete from queue]
  S -->|4xx validation| V[Drop + log]
  S -->|5xx/timeout| W[Retry exponential backoff]
  T --> R
```

## 11. Settings, privacy, deletion
- Theme: Light / Dark / System.
- Privacy: ghost mode, precision, share only while app visible (foreground-only option), breadcrumb retention (0/7/30 days).
- Devices: list sessions/trusted devices, "Sign out all others".
- Delete account: warning → password → OTP → confirm text "DELETE" → soft-disable + sign out → email confirmation → purge job ≤ 30 days.
- Export: password + OTP → email with signed link (24 h) to ZIP (JSON + GPX).

## 12. Global error and empty states
| State | Behavior |
|---|---|
| No internet | Banner "You're offline — data will sync"; read-only cached data |
| Server error | Toast + retry; Sentry event; no raw errors shown |
| Permission denied | Explain value; deep link to system settings (`Linking.openSettings()`) |
| Session expired | Silent refresh; on failure → login with return-to path |
| Update required | Blocking screen driven by `min_supported_version` remote config |
| Maintenance | Banner / blocking per config |

## 13. Screen inventory (IDs used in 04 and tests)
S01 Splash · S02 Public Landing · S03 Sign up · S04 Consent · S05 Verify email OTP · S06 Login · S07 Login OTP · S08 Forgot/Reset · S09 Onboarding · S10 Home (trips) · S11 Create trip · S12 Join trip · S13 Trip: Map · S14 Trip: Members · S15 Trip: Rally · S16 Trip: Alerts/SOS · S17 Trip settings/Invite · S18 History · S19 Replay · S20 Profile · S21 Settings · S22 Theme · S23 Privacy controls · S24 Devices · S25 Legal viewer · S26 Delete/Export · S27 Update-required/Maintenance.
