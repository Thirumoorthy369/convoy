# 05 — System Design: Convoy

## 1. Architecture overview

```mermaid
flowchart LR
  subgraph Device[Mobile app - Expo/React Native]
    UI[UI + Router]
    LOC[Location service + Task Manager]
    Q[(SQLite offline queue)]
    SS[(SecureStore)]
  end
  subgraph SB[Supabase]
    AUTH[Auth + Custom Access Token Hook]
    RT[Realtime: Broadcast + Presence]
    PG[(Postgres + PostGIS + RLS)]
    EF[Edge Functions: otp-send, otp-verify, trip-join, notify, account-delete, data-export]
    ST[Storage]
    CRON[pg_cron + pg_net]
  end
  SMTP[SMTP provider]
  PUSH[Expo Push -> FCM]
  SENTRY[Sentry]
  UI --> AUTH
  UI --> PG
  UI <--> RT
  LOC --> Q --> PG
  LOC --> RT
  UI --> EF
  EF --> SMTP
  PG -- webhook --> EF
  EF --> PUSH
  CRON --> PG
  UI --> SENTRY
  EF --> SENTRY
```

## 2. Components and responsibilities
| Component | Responsibility | Trust level |
|---|---|---|
| Mobile app | UI, sensors, local queue, theme, anonymous demo | **Untrusted** (can be modified, rooted) |
| Supabase Auth | Identity, sessions, refresh rotation, password rules | Trusted |
| Access token hook | Adds `twofa` claim only when verified session record exists | Trusted |
| Postgres + RLS | Source of truth + authorization | Trusted |
| Realtime private channels | Ephemeral fan-out; authorization via RLS on `realtime.messages` | Trusted |
| Edge Functions | OTP, privileged operations with service role (server-side only) | Trusted |
| SMTP provider | Email delivery | Semi-trusted (no secrets besides code in email) |
| Expo/FCM | Push delivery | Semi-trusted (payload minimal, no precise location in push body) |

## 3. Key data flows

### 3.1 Live location
1. App samples location → assigns `seq`.
2. Writes to SQLite; if online, sends **Broadcast** on private channel `trip:<trip_id>` (payload: user_id, lat, lng, speed, heading, battery, ts).
3. Every ≥ 15 s: upsert `location_latest`. Every 30 s/50 m: batched insert `location_breadcrumbs`.
4. Other clients subscribe to channel; Presence tracks online state.
5. Trigger on `location_latest` evaluates falling-behind; inserts `alerts` → webhook → `notify` → push.

Why Broadcast + sparse DB writes: avoids a DB write per sample per member (cost, WAL load, free-tier limits) while keeping near-real-time UX and durable history.

### 3.2 Join trip
App → `trip-join` (validates code, expiry, max uses, ban list, member cap, rate limit) → inserts `trip_members` under service role → returns trip id. Realtime channel authorization then permits that user.

### 3.3 SOS
Insert `sos_events` (RLS: member of active trip) → DB webhook → `notify` → push to other members, priority high; recipients subscribe to `alerts` table changes for in-app full-screen UI.

## 4. Realtime authorization
- Channels are **private**; policy on `realtime.messages` allows `SELECT/INSERT` only if `is_2fa_ok()` and the topic `trip:<id>` matches a trip where `auth.uid()` is an active member and trip is active.
- Clients cannot subscribe to arbitrary topics. Presence payload limited to non-sensitive fields.
- Broadcast payloads validated client-side (Zod) — never trusted for authority (only display).

## 5. Authentication and 2FA design

```mermaid
sequenceDiagram
  participant App
  participant Auth as Supabase Auth
  participant Hook as Access Token Hook
  participant OTP as otp-send / otp-verify
  participant DB as Postgres
  App->>Auth: signInWithPassword
  Auth->>Hook: build JWT (session_id=S)
  Hook->>DB: SELECT verified FROM session_2fa WHERE session_id=S
  DB-->>Hook: none
  Hook-->>Auth: claims { twofa:false }
  Auth-->>App: AAL1 session
  App->>OTP: otp-send(purpose=login)
  OTP->>DB: insert challenge (hash, expiry, attempts=0)
  OTP-->>App: 202
  App->>OTP: otp-verify(code)
  OTP->>DB: check hash, attempts, expiry; insert session_2fa(S)
  OTP-->>App: ok
  App->>Auth: refreshSession()
  Auth->>Hook: build JWT (session_id=S)
  Hook-->>Auth: { twofa:true }
  Auth-->>App: new JWT with twofa=true
```
- `public.is_2fa_ok()` = `coalesce((auth.jwt() ->> 'twofa')::boolean, false)`.
- Logout / refresh-token reuse / password reset → delete `session_2fa` rows.
- JWT lifetime 15 min; `twofa` re-evaluated at each refresh (hook reads DB), so revocation takes effect within 15 min — **plus** a `revoked_at` check inside `is_2fa_ok()` for immediate effect on sensitive tables.
- Brute force: attempts counter per challenge + per-account windows + IP limits + CAPTCHA.
- Email OTP weakness acknowledged (email account compromise defeats it) → mitigations: trusted device scope limited, sensitive actions need fresh OTP, optional TOTP (F-34), login alerts by email.

## 6. Offline and consistency
- At-least-once delivery from client; server idempotency via unique `(trip_id, user_id, seq)`.
- Ordering by `seq` then `recorded_at`; server ignores out-of-window timestamps.
- Conflict policy: last-write-wins for `location_latest` (by `seq`), append-only for breadcrumbs.
- Queue limits: 5 000 rows or 24 h; oldest dropped first except SOS (never dropped until sent or cancelled).

## 7. Observability
| Signal | Tool | Alert |
|---|---|---|
| Crashes / JS errors | Sentry (release + dist + source maps) | New issue in prod, crash-free < 99% |
| Edge Function errors/latency | Supabase logs + Sentry | Error rate > 2% 5 min |
| OTP delivery | custom counter table + SMTP webhooks (bounce/complaint) | Bounce > 5%, send failures |
| DB health | Supabase dashboard, `pg_stat_statements` | CPU > 80% 10 min, connections > 80% |
| Realtime | channel count, message rate | near plan limits |
| Uptime | external monitor on `health` | down > 2 min |
| Security events | `audit_log` (login failures, lockouts, SOS, role changes) | spike detection query + email |
Structured JSON logs; no PII (emails hashed, no coordinates) in logs.

## 8. Capacity and cost model (planning numbers)
- 500 concurrent active trips × 8 members = 4 000 clients; each sends a Broadcast per 5 s ≈ 800 msgs/s.
- DB writes: `location_latest` 4 000 / 15 s ≈ 270 writes/s (upserts, small rows); breadcrumbs batched ≈ 130 rows/s.
- Realtime message and concurrent-connection quotas differ by plan — **verify current Supabase plan limits** and load-test in staging (07) before launch. Free tier is for development/closed beta; production should use a paid plan.

## 9. When do we need a separate backend?
| Trigger | Action |
|---|---|
| Realtime messages/connections exceed plan limits or need custom fan-out | Move fan-out to a dedicated WebSocket service (Node/Go + Redis) |
| Heavy batch jobs (large exports, analytics) | Worker service / queue |
| Need non-HTTP protocols or long-running processes > Edge limits | Container service (Fly/Render/Cloud Run) |
| Compliance requiring data residency Supabase can't give | Self-host Supabase or own stack |
| Vendor risk / cost at scale | Self-hosted Postgres + services (schema is plain Postgres, portable) |
Design keeps portability: business rules in SQL/RPC + small functions; no proprietary lock beyond Auth/Realtime APIs.

## 10. Failure modes (FMEA excerpt)
| Failure | Impact | Mitigation |
|---|---|---|
| SMTP down | Users can't log in on new device | Secondary SMTP provider; trusted-device path; status banner; admin alert |
| Realtime outage | No live updates | App falls back to polling `location_latest` every 10 s |
| DB failover | Brief errors | Retry with jitter; queue holds data |
| Push provider delay | Late alerts | In-app realtime alerts as primary when foreground; SOS repeat |
| Clock skew on device | Wrong timestamps | Server `received_at`; skew detection |
| Abuse (spam OTP) | Cost + harassment | Rate limits, CAPTCHA, per-IP/account caps, email domain checks |
| Secret leak | Compromise | Rotation runbook (11), scoped keys, no service key in app |

## 11. Architecture decision records
| ADR | Decision | Reason |
|---|---|---|
| 001 | Supabase-only backend | Speed, cost, fewer moving parts |
| 002 | Custom 2FA via Edge Functions + token hook | Email OTP not native in Supabase MFA |
| 003 | Broadcast for live points, DB sampled | Scale + cost |
| 004 | PostGIS geography for distance | Correct on a sphere, indexed |
| 005 | Dev build (not Expo Go) | Background location + native modules |
| 006 | No precise location in push bodies | Privacy on lock screens |
| 007 | Offline queue in SQLite | Durable, ordered |
