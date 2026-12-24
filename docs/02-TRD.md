# 02 — Technical Requirements Document (TRD): Convoy

Version 1.0 · Companion to 01-PRD, 05-SystemDesign, 06-SchemaDesign

## 1. Technology decisions

| Layer | Choice | Rationale |
|---|---|---|
| Mobile framework | Expo (latest stable SDK at project start; pin exact version) + Expo Router | Fast builds, OTA, config plugins |
| Language | TypeScript, `strict: true` | Safety |
| Native needs | **Development build** (`expo-dev-client`), not Expo Go | Background location, Maps key, secure storage |
| UI | StyleSheet + design tokens (see 04); optional NativeWind | Full theme control |
| State (client) | Zustand | Simple, small |
| State (server) | TanStack Query | Caching, retries, offline |
| Forms | React Hook Form + Zod | Shared validation schemas |
| Map | MapLibre (`@maplibre/maplibre-react-native`) with a free tile provider **or** `react-native-maps` (Google Maps key) | Decision gate in §11 |
| Location | `expo-location` + `expo-task-manager` | Background updates |
| Local DB / queue | `expo-sqlite` (offline queue, breadcrumbs) | Ordered, durable |
| Secrets on device | `expo-secure-store` (+ AES-wrapped session storage, see 09) | Keystore-backed |
| Notifications | `expo-notifications` + FCM v1 (Expo push service) | Free |
| Backend | **Supabase** only (Auth, Postgres 15+ + PostGIS, Realtime, Storage, Edge Functions on Deno, pg_cron, pg_net) | One managed platform |
| Email (OTP) | SMTP provider (Brevo / Resend SMTP / Amazon SES / Gmail app-password for dev only) via Edge Function | Requirement: SMTP OTP |
| CAPTCHA | Cloudflare Turnstile (supported by Supabase Auth) | Abuse control |
| Crash/errors | Sentry (`@sentry/react-native`) with PII scrubbing | Observability |
| CI/CD | GitHub Actions + EAS Build/Submit | Repeatable releases |
| Testing | Jest, RNTL, MSW, pgTAP, Deno test, Maestro, k6 | See 07 |

## 2. Is a separate backend needed?
**No for MVP.** Mapping of needs → Supabase capability:

| Need | Supabase feature |
|---|---|
| Users, sessions, password reset | Auth (custom SMTP, leaked-password protection, rate limits, CAPTCHA) |
| Authorization | Postgres Row Level Security |
| Live positions | Realtime **Broadcast** (private channels, RLS on `realtime.messages`) + **Presence** |
| Durable data | Postgres + PostGIS |
| Email OTP 2FA | Edge Functions `otp-send` / `otp-verify` + Auth custom access token hook |
| Push fan-out | DB webhook → Edge Function `notify` → Expo push API |
| Scheduled cleanup | `pg_cron` |
| Files (avatars) | Storage with RLS |
Add a separate service only when a trigger in 05 §9 fires.

## 3. Functional technical requirements

### 3.1 Authentication and 2FA
- Primary credential: Supabase Auth email + password.
- Second factor: email OTP implemented by Edge Functions (design in 05 §5, schema in 06 §4).
- Enforcement: custom JWT claim `twofa=true` added by **Custom Access Token Hook** only when a verified `session_2fa` row exists for the JWT's `session_id`. All RLS policies on user data require `public.is_2fa_ok()`.
- OTP: 6 digits from CSPRNG, stored as HMAC-SHA256(code, server pepper + challenge_id), TTL 10 min, 5 attempts, 60 s resend cooldown, 5 sends/hour/account, constant-time compare, single use.
- Trusted device: random 256-bit token stored hashed server-side, raw in SecureStore; 30-day expiry; revocable; skips OTP only for **login**, never for sensitive actions.
- Email templates: plain + HTML, no links containing the code, include request metadata (time, approximate location by IP, device) and "not you?" guidance.

### 3.2 Location pipeline
| Parameter | Value |
|---|---|
| Foreground sampling | 3–5 s, `Accuracy.High` |
| Background sampling | adaptive: moving 5–10 s; stationary 60 s; battery < 20% → 30 s |
| Broadcast to channel | every sample (ephemeral, not stored) |
| `location_latest` upsert | at most every 15 s per member (or on status change) |
| Breadcrumb insert | every 30 s or ≥ 50 m moved, batched ≤ 20 points/request |
| Accuracy filter | drop samples with `accuracy > 100 m` for breadcrumbs |
| Idempotency | `(trip_id, user_id, seq)` unique; client monotonic `seq` |
| Offline | SQLite queue; flush oldest-first in batches; max age 24 h then drop |
| Clock | send device time + server stamps `received_at`; reject `recorded_at` > now + 5 min |

### 3.3 Alerts (server-side)
- Falling-behind: trigger on `location_latest` upsert → SQL function computes distance (PostGIS `geography`) to trip leader (or group centroid) → creates `alerts` row if distance > threshold for > N seconds (state kept in `member_alert_state`). Debounced (one alert per member per 5 min).
- Signal-lost: `pg_cron` every minute flags members with `updated_at < now() - interval '120 seconds'` in active trips.
- SOS: `sos_events` insert → webhook → push with `priority: high`, Android channel `sos`.

### 3.4 Notifications
Android channels: `sos` (max importance), `alerts` (high), `rally` (default), `social` (low). Token lifecycle: register on login, refresh on change, delete on logout/delete account, prune on `DeviceNotRegistered` receipt.

### 3.5 Deep links
- Scheme `convoy://` and HTTPS App Links `https://convoy.example/join/<code>` with `assetlinks.json` (autoVerify).
- Join code: 8 chars, Crockford base32, 40 bits entropy, server-validated, attempt-limited (10/hour/user).

## 4. API surface (Edge Functions; all HTTPS, JSON)
| Function | Method | Auth | Purpose | Rate limit |
|---|---|---|---|---|
| `otp-send` | POST | Bearer (AAL1 session) or signup token | Create + email OTP (purpose: login/signup/reset/delete/email-change) | 5/h/account, 20/h/IP |
| `otp-verify` | POST | Bearer | Verify code; on success create `session_2fa` row; optionally issue trusted-device token | 10/15 min/account |
| `trip-join` | POST | Bearer + 2FA | Validate code, add member | 10/h/user |
| `trip-end` | POST | Owner | End trip, schedule purge | — |
| `notify` | POST | DB webhook secret | Fan-out push | internal |
| `account-delete` | POST | Bearer + recent OTP | Soft-disable, enqueue erase | 2/day |
| `data-export` | POST | Bearer + recent OTP | Build ZIP, signed URL 24 h | 2/day |
| `health` | GET | none | Liveness (no data) | 60/min/IP |
Everything else uses PostgREST/RPC under RLS (no service key on device, ever).

### Standard error envelope
```json
{ "error": { "code": "OTP_INVALID", "message": "Invalid or expired code.", "retry_after": 30 } }
```
Codes: `AUTH_REQUIRED`, `TWOFA_REQUIRED`, `OTP_INVALID`, `OTP_LOCKED`, `RATE_LIMITED`, `INVITE_INVALID`, `TRIP_FULL`, `FORBIDDEN`, `VALIDATION_FAILED`, `INTERNAL`. Messages are generic for auth failures.

## 5. Non-functional technical requirements
| Category | Requirement |
|---|---|
| Latency | Edge Function p95 < 500 ms (excluding SMTP); Broadcast delivery p95 < 1 s |
| Throughput | 30 members × 1 msg/5 s per trip; design for 500 concurrent active trips on a paid plan |
| Data growth | Breadcrumbs ≈ 120 rows/hour/member; partition monthly; purge per retention |
| Retention | Breadcrumbs 30 days after trip end (user can shorten to 0); SOS audit 1 year; OTP challenges 24 h; audit log 1 year |
| Bundle | Android AAB < 40 MB; JS bundle < 6 MB |
| Observability | Sentry (app + functions), Supabase logs, uptime monitor on `health`, alert on error rate > 2% |
| Backups | Daily (provider) + weekly logical dump to private bucket; quarterly restore drill |
| Config | No secrets in repo; EAS secrets + Supabase secrets; `EXPO_PUBLIC_*` only for public values |

## 6. Environments
| Env | Supabase project | Purpose |
|---|---|---|
| local | Supabase CLI (Docker) | Dev, migrations, pgTAP |
| staging | separate project | E2E, VAPT, load tests |
| production | separate project | Live |
Separate SMTP sender domains/keys, separate FCM keys, separate signing credentials per env.

## 7. Permissions (Android manifest via app config)
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`, `INTERNET`, `VIBRATE`, `USE_BIOMETRIC` (optional app lock). No contacts/SMS/call permissions.

## 8. Dependency policy
Pin exact versions; Renovate/Dependabot weekly; `npm audit --omit=dev` and OSV scan in CI (fail on High+); lockfile committed; no abandoned packages (> 12 months without release needs justification); verify New-Architecture compatibility at reactnative.directory.

## 9. Coding standards
ESLint (strict, security plugin), Prettier, TS strict, no `any` without comment, Zod validation at every trust boundary, no `console.log` in production builds, feature folders, max function complexity 10, conventional commits.

## 10. Build and release
EAS profiles `development` / `preview` (APK) / `production` (AAB); versionCode auto-increment; Play App Signing; ProGuard/R8 on; source maps and mapping files uploaded to Sentry; OTA (EAS Update) only for JS-safe fixes with a staged channel.

## 11. Open decisions (gate before Phase 2)
| Decision | Option A | Option B | Default |
|---|---|---|---|
| Map | MapLibre + free tiles (no billing account) | Google Maps via react-native-maps (key + billing account) | A |
| SMTP provider | Brevo/Resend free tier | SES | Brevo (dev), SES (prod) |
| Android Edge SMTP port | Use 465 implicit TLS or provider HTTPS API (outbound 25/587 can be blocked in Edge Functions — verify) | — | 465 |

## 12. Traceability
F-03 → §3.1, §4 · F-09/12/13/15 → §3.2, §3.3 · F-16 → §3.4 · F-07 → §3.5 · F-21 → §4 · NFRs → §5.
