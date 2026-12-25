# PROGRESS.md — Convoy loop state (single source of truth)

Status values: `TODO | IN_PROGRESS | DONE | BLOCKED-HUMAN | BLOCKED-TECH`. Phases per docs/09 §3 (P0–P6). Deps = task IDs that must be DONE first. Evidence = test names + commit hash (filled when DONE).
`BLOCKED-HUMAN` tasks need something only the owner can provide — instructions are in `ENV-SETUP.md` or in the task text.

## 1. Backlog

### P0 — Repo, tooling, CI, Supabase local, theme tokens
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P0-01 | Scaffold Expo app at repo root: verify current Expo SDK/versions in official docs, pin exact, TS `strict`, Expo Router, folder layout | 02§1, 09§2,4 | — | DONE | `npm run typecheck` clean; `expo-doctor` 20/20; `expo export --platform android` → Hermes .hbc 2.5 MB; D-011..013; commit in cycle log |
| P0-02 | ESLint (security plugin, complexity ≤10, no-console, no-explicit-any) + Prettier + scripts `typecheck`/`lint`/`format` | 02§9 | P0-01 | DONE | lint-selftest: 11 checks OK (hex/rgba colour, service_role, console, any, eval, complexity>10, non-literal RegExp, clean code, tokens-file exemption); npm run lint 0 warnings; format:check clean; typecheck clean |
| P0-03 | Jest (jest-expo) + RNTL + MSW harness, coverage thresholds (85% global, 90% auth/queue/validators), sample test | 07§1 | P0-01 | DONE | jest 30.5.2 + jest-expo 58.0.12 + RNTL 14.1.0 + msw 2.15.0: 4 tests pass (index.test.tsx 'renders the Convoy header', layout.test.tsx 'mounts the router', msw.test.ts x2 incl. unhandled-request fails); coverage 100% (threshold 85/85/85/80) |
| P0-04 | Design tokens + ThemeProvider (light/dark/system, persisted, status bar) + tests in both themes (F-18) | 04§2-3, 09§5 | P0-03 | DONE | theme/tokens.test.ts (6, exact doc values), theme/ThemeProvider.test.tsx (8: system/dark/light, persist, invalid stored, storage fail, outside-provider), index.test.tsx light+dark token colours; commit 8a9915d; D-014 |
| P0-05 | Contrast script over tokens (text ≥4.5:1, UI ≥3:1) → `npm run contrast` | 04§2.1, 07§2 | P0-04 | DONE | npm run contrast; theme/contrast.test.ts (5 incl. 2 negative controls); D-015, F-002 |
| P0-06 | `app.config.ts` essentials: scheme, permissions list, allowBackup=false, cleartext off, plugins, env via `EXPO_PUBLIC_*` | 09§16, 02§7 | P0-01 | DONE | app.config.test.ts (10 tests: permissions exact, blocked perms, allowBackup, App Link autoVerify, env-swappable package/host, location+build-properties plugins, tokens drift, no secrets); expo config resolves; expo prebuild manifest verified (D-016) |
| P0-07 | `.env.example`, `.gitignore` audit, `scripts/scan-secrets` (gitleaks if present else grep `service_role`/keys/passwords) | 09§4, 08§10 | P0-01 | DONE | scan-secrets.test.ts (9 pattern cases + allowlist + repo-clean), check-env.test.ts (parse, public-var safety, https rule, .env.example files); npm run scan:secrets clean (gitleaks absent -> P0-12); npm run check:env; verify now includes pin:check + scan:secrets |
| P0-08 | Supabase CLI as pinned devDependency; `supabase init`; config.toml (auth, hook placeholder, inbucket), seed.sql, baseline extensions migration | 06§1, 09§4 | P0-01 | DONE | STATIC part only: __tests__/supabase/config.test.ts (7: jwt 900, rotation, pwd 12, confirmations, secure changes, redirects, local_smtp, extensions migration, seed); CLI 2.121.0 runs. db reset/start NOT run (Docker paused, P0-09) - applying proven in P0-10 |
| P0-09 | **Unpause / start Docker Desktop** (currently "manually paused") so `supabase start` works | env (D-005) | — | DONE | Docker Desktop resumed by user; supabase start OK (12 containers) |
| P0-10 | pgTAP harness: `npx supabase test db` + generic guard test "every public table has RLS enabled+forced" (RLS-12) | 07§4 | P0-08, P0-09 | DONE | npx supabase db reset exit 0 (applies 20261023101703_extensions.sql); npx supabase test db exit 0: 000_rls_guard.test.sql 5/5 (extensions schema x3, every public table RLS enabled+forced, negative control) |
| P0-11 | Setup: install Deno; Edge Function test harness (`deno test`, fmt, lint, `deno.lock`) with `_shared` skeleton | 11§7, 08§4 | P0-08 | DONE | supabase/functions/deno.json + deno.lock; _shared/response.ts + response_test.ts (4 Deno tests pass); deno lint + fmt --check clean; npm run test:functions / lint:functions |
| P0-12 | Setup: install gitleaks + Semgrep (or record fallback); document in CLAUDE.md | 07§2 | — | DONE | Deno 2.9.8, gitleaks 8.30.1 (history: 12 commits, no leaks), Semgrep 1.182.1 (p/typescript+p/secrets clean); npm run scan:semgrep; D-018 |
| P0-13 | GitHub Actions workflows (verify, security, db, functions; build/e2e/perf stubs); no remote push | 11§5 | P0-02,03,10,11 | DONE | STATIC: __tests__/repo/ci.test.ts (triggers, read-only perms, 4 jobs, SHA-pinned actions, gate commands, no secrets) - workflows not executed (no remote, D-019) |
| P0-14 | Repo hygiene: PR template (11§4), CODEOWNERS, dependabot.yml, SECURITY.md/security.txt template | 11§4, 08§7 | — | DONE | ci.test.ts hygiene tests: PR template (doc 11 §4), CODEOWNERS (placeholder handle P0-H8), dependabot weekly npm+actions, SECURITY.md (90 days), docs/security.txt.template |
| P0-15 | i18n scaffold (strings externalised, English) + key-check script | 01§6, 07§2 | P0-01 | DONE | i18n.test.ts (5) + check-i18n.test.ts (3); npm run check:i18n in verify; index uses t('app.name') |
| P0-17 | Audit gate script `scripts/audit-gate`: fail on High/Critical `npm audit --omit=dev` except reviewed allowlist (GHSA-vfj7-8cjw-p6xm, GHSA-86w9-cpqp-85rv; expiry 2026-11-23) — D-013 | 07§2 | P0-01 | DONE | audit-gate.test.ts (5 incl. expiry); npm run audit:gate OK against real npm audit (2 allowlisted, D-013) |
| P0-16 | Phase-0 exit check: all local gates green, evidence recorded | 09§3 | P0-01..15, P0-17 | DONE | Exit gates all exit 0: verify (88 tests, L100%), contrast, deno test+lint+fmt, audit:gate, semgrep, expo-doctor, supabase test db, gitleaks history; commit e494c72+ |
| P0-H1 | Supabase **staging** + **production** projects, project ref/URL/keys (ENV-SETUP §2) | 02§6 | — | BLOCKED-HUMAN | |
| P0-H2 | SMTP provider account + sender domain (ENV-SETUP §4) | 02§11 | — | BLOCKED-HUMAN | |
| P0-H3 | Cloudflare Turnstile widget keys (ENV-SETUP §5) | 02§1 | — | BLOCKED-HUMAN | |
| P0-H4 | Sentry org/projects + DSNs (ENV-SETUP §6) | 02§1 | — | BLOCKED-HUMAN | |
| P0-H5 | Expo/EAS account + project id (ENV-SETUP §7) | 02§10 | — | BLOCKED-HUMAN | |
| P0-H6 | Firebase project + FCM v1 key uploaded to Expo (ENV-SETUP §8) | 02§3.4 | P0-H5 | BLOCKED-HUMAN | |
| P0-H8 | GitHub username/team for CODEOWNERS + create a (private) GitHub repo and add the remote so CI can actually run; the loop never pushes without your say-so | 11§1 | — | DONE | public repo github.com/Thirumoorthy369/convoy, CODEOWNERS set, CI run 51637195144: 4/4 jobs green (D-039). Branch protection stays in P5-27 |
| P0-H7 | Decide real Android package id + domain (assetlinks, universal links) (ENV-SETUP §11) | D-010 | — | BLOCKED-HUMAN | |

### P1 — Landing, theme, legal, signup/login, email-OTP 2FA, route guard
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P1-01 | Migration: enums, `profiles` (+handle_new_user trigger), `app_config`, `consents`, `consent_records`, `audit_log` + RLS + pgTAP | 06§3,5 | P0-10 | DONE | migrations 20261023110000_core_tables.sql; pgTAP 010_core_tables.test.sql (25) + 000 guard; mutation-checked |
| P1-02 | Migration: `otp_challenges`, `session_2fa`, `trusted_devices`, `rate_limits` (RLS on, zero client policies) + pgTAP RLS-06 | 06§5 | P1-01 | DONE | 20261023110100_security_tables.sql; pgTAP 020_security_tables.test.sql (17) RLS-06 |
| P1-03 | `is_2fa_ok` / `is_active_member` / `is_leader` (SECURITY DEFINER, search_path) + pgTAP incl. revoked_at | 06§6, RLS-09 | P1-02 | DONE | is_2fa_ok only (is_active_member/is_leader moved to P2-01, D-020); 030_helpers_and_policies.test.sql (22) + 001_definer_guard (RLS-09) |
| P1-04 | `custom_access_token_hook` (fail closed) + config.toml enable + pgTAP (true/false/error⇒false) | 06§6, 09§8.4 | P1-03 | DONE | 040_token_hook.test.sql (14); auth-db.itest.ts AUTH-04/05/21 with real tokens; config hook enabled |
| P1-05 | RLS `profiles` (self; peers via safe view stub) + pgTAP anon/AAL1/self/peer (AUTH-04 DB-level, RLS-07) | 06§7 | P1-03 | DONE | profiles self select/update policies + column grants; 030 tests (AAL1 0 rows, other-user update no-op, disabled_at/id 42501); peer safe view deferred to P2-19 |
| P1-06 | SQL atomic `rate_limit_hit()` (window counter) + pgTAP concurrency | 06§5, 08§4 | P1-02 | DONE | 050 pgTAP (sliding window, retry_after); auth-db.itest.ts 20 parallel hits => exactly 5 |
| P1-07 | SQL atomic OTP attempt-increment/lock/consume function + pgTAP race (AUTH-12, VAPT-04) | 09§8.3 | P1-02 | DONE | 050 pgTAP (cooldown, TTL, single live, max 5, single use); auth-db.itest.ts parallel create/guess/consume |
| P1-08 | Edge `_shared`: otp.ts (hmac, randomCode, safeEqual), error envelope, Zod schemas, audit helper, method/size guards + Deno tests | 09§8.1, 02§4 | P0-11 | DONE | _shared/{otp,request,response,store,supabase_store}.ts; Deno tests (RFC 4231 HMAC, unbiased code, constant-time compare) |
| P1-09 | Edge `health` + test | 02§4 | P1-08 | DONE | health/handler_test.ts (2); otp-functions.itest.ts health |
| P1-10 | Edge `otp-send`: auth, Zod, limits (5/h acct, 20/h IP, 60 s cooldown), invalidate older, SMTP 465, audit, generic errors + Deno tests (mock SMTP) | 09§8.2 | P1-06, P1-08 | DONE | otp-send/handler_test.ts (8); otp-functions.itest.ts end to end; signup/reset purposes are P1-13 |
| P1-11 | Email templates (plain+HTML, request metadata, no link with code, anti-phishing line, encoded fields) + tests (AUTH-24) | 02§3.1, 08§6 | P1-10 | DONE | _shared/email_test.ts (AUTH-24 content, no links, escaped user agent, masked IP) |
| P1-12 | Edge `otp-verify`: atomic attempts, constant-time, lock, single-use, purpose/user binding, `session_2fa` insert for login + Deno tests | 09§8.3 | P1-07, P1-08 | DONE | otp-verify/handler_test.ts (9); otp-functions.itest.ts verify, lock, reuse, audit |
| P1-13 | `otp-verify` extras: signup confirm (admin API), reset grant, trusted-device token (256-bit, hashed, 30 d) + tests | 09§8.3, F-04 | P1-12 | DONE | otp-send public_test, otp-verify public_test, trusted-device handler_test, password_test, 070 pgTAP (35), signup-reset.itest.ts; new password-reset and trusted-device functions |
| P1-14 | Local mail sink (Supabase Inbucket/Mailpit) wired to `otp-send` for dev + test reader helper | 07§16 | P1-10, P0-09 | DONE | mail sink via alias inbucket:1025; scripts/setup-local-functions-env.cjs; itest reads the mail |
| P1-40 | Design pass: mockups of landing, login, email code, trips, live map and SOS in light and dark, for owner approval before screens are built (P1-17, P1-22, P1-28..30, P2-09, P2-18, P3-13) | 04; owner request | — | DONE | approved by the owner 2026-12-24; screens built from the mockups |
| P1-15 | `secureStorage` (AES key in SecureStore + encrypted blob) + Supabase client + tests | 09§6 | P0-03 | DONE | secureStorage.test.ts (6: round-trip, ciphertext only, fresh nonce, tamper, concurrent key) |
| P1-16 | Zod validators: email, password (≥12, common-password), displayName, OTP (strip spaces/dashes), join code regex; **add 90% per-path Jest coverage threshold for validators** | 01§7, 09§11 | P0-03 | DONE | validators.test.ts; 90% per-path coverage threshold added |
| P1-17 | Core components v1: Button, TextField, Checkbox, Card, Banner/Toast, Skeleton, EmptyState, ErrorState (states, a11y labels, both themes) | 04§4 | P0-04 | DONE | components.test.tsx in both themes (button, field, checkbox, banner) |
| P1-18 | OtpInput (6 boxes, paste, one-field semantics, live-region errors, no auto clipboard read) + tests | 04§5, M-13 | P1-17 | DONE | components.test.tsx OtpInput (one field, paste, autoComplete off) |
| P1-19 | PasswordStrengthMeter + breached-password check (HIBP k-anon vs Supabase leaked protection; see D-009) + tests (AUTH-03) | 01§7 | P1-16, P1-17 | DONE | PasswordStrength on sign-up and reset; flows.test.tsx strength; breach check on server (D-027) |
| P1-20 | `useAuthState` (session, `twofa` claim decode, consent) + route guard in `_layout` + tests per branch; **add 90% per-path coverage threshold for src/features/auth** | 03§1, 09§7 | P1-15 | DONE | guard.test.ts + flows.test.tsx; 90% lines threshold for src/features/auth |
| P1-21 | S01 Splash (theme, session, consent version) | 03§13 | P1-20 | DONE | splash overlay while the session loads (app/_layout.tsx) |
| P1-22 | S02 Landing: hero, CTAs, how-it-works, feature grid, trust strip, FAQ, footer links, theme toggle; no permissions; a11y; both themes (F-01, US-08) | 04§5 | P1-17 | DONE | flows.test.tsx S02; checked in web preview; Contact link waits for a support mailbox |
| P1-23 | S02 demo map: scripted path animation module (≤5 markers, reduce-motion), pure-logic tests, works without permissions | 09§12 | P1-22 | DONE | legal.test.ts demo route; DemoMap stops for reduced motion |
| P1-24 | S22 Theme screen + toggle persisted; status/nav bar follow theme (US-07) | F-18 | P0-04 | DONE | (app)/settings: Light/Dark/System, legal links, sign out; flows.test.tsx S21/S22 |
| P1-25 | Legal: bundle `assets/legal/{privacy,terms}.md` (from docs 12, 13), `LEGAL_VERSION`, native markdown renderer, S25 (ToC/version), reachable pre-login + offline | F-19, 09§13 | P1-17 | DONE | legal.test.ts (bundled text equals docs 12/13, version matches server); offline, before login |
| P1-26 | S04 Consent + `record_consents` RPC + re-consent gate on version bump + pgTAP (PRIV-06) | F-19 | P1-01, P1-25, P1-20 | DONE | 080 pgTAP record_consents; flows.test.tsx re-consent |
| P1-27 | S03 Signup: form, strength meter, consent checkbox, CAPTCHA slot (D-008), neutral duplicate-email handling (AUTH-02); **create accounts only via otp-send {purpose:signup}; password, name and consent go with the code (D-025)** | F-02 | P1-19, P1-26 | BLOCKED-HUMAN | screen, meter and flow done; CAPTCHA waits for P1-H1 |
| P1-28 | S05 Verify email OTP (resume pending after kill, resend 60 s, timer 10:00) | F-02 | P1-12, P1-18, P1-27 | DONE | flows.test.tsx + real sign-up in web preview; after app restart returns to the form (D-029) |
| P1-29 | S06 Login: generic errors, backoff, CAPTCHA after 3 failures, FLAG_SECURE | F-03, AUTH-26 | P1-20 | BLOCKED-HUMAN | screen, generic errors, capture block, back-off after 3 failures (flows.test.tsx) done; CAPTCHA waits for P1-H1 |
| P1-30 | S07 Login OTP: trust-device checkbox, attempts left, lock ⇒ restart, `refreshSession` for twofa; **redeem trusted-device token via the trusted-device function** | F-03, US-01 | P1-12, P1-18, P1-29 | DONE | flows.test.tsx + real log-in in web preview |
| P1-31 | S08 Forgot/Reset: neutral message, code (otp-verify reset), new password via password-reset function (D-025) | F-04 | P1-13, P1-19 | DONE | flows.test.tsx forgot password; server behaviour in signup-reset.itest.ts |
| P1-32 | Lockout + enumeration controls: 10 fails/15 min per account+IP, timing-equalised login/reset, audit events | 01§7, AUTH-13 | P1-10 | BLOCKED-HUMAN | per-account lockout + audit: 090 pgTAP (17), auth-suite lockout. Not per IP, hosted hook is Team/Enterprise only (D-031); login timing not equalised (F-009, needs P1-H1) |
| P1-33 | S09 Onboarding: profile (name/vehicle), permission primers (no OS prompts yet) | S09, 04§6 | P1-17, P1-20 | DONE | (app)/onboarding after sign-up: vehicle + permission notes; flows.test.tsx; auth-suite vehicle save. Name is set at sign-up |
| P1-34 | Integration harness: Jest against local Supabase, synthetic seeded users, mail-sink reader | 07§1,16 | P1-14 | DONE | __tests__/integration (helpers, mail reader); npm run test:integration |
| P1-35 | AUTH-01…12 integration tests | 07§3 | P1-34, P1-27..30 | DONE | AUTH-01…12 covered (scorecard rows) |
| P1-36 | AUTH-13…20 (timing n≥200, brute force, JWT tamper, refresh reuse, trusted device) | 07§3 | P1-35 | BLOCKED-HUMAN | AUTH-14,15,16,18,19,20 pass; AUTH-13 fails (F-009, needs P1-H1); AUTH-17 sensitive actions arrive in P5 |
| P1-37 | AUTH-21…28 except 22/23 full flows (D-007): logout revoke, SMTP failure, CAPTCHA, timeouts, clock skew | 07§3 | P1-36 | BLOCKED-HUMAN | AUTH-21, 28 pass; 27 enforced locally, hosted needs Pro (D-031); 25 alerting needs P0-H4; 26 needs P1-H1 |
| P1-38 | Component tests S01–S09 both themes + a11y label audit (P1 screens) | 07§1,13 | P1-33 | DONE | screens.test.tsx: 11 screens x 2 themes (tokens only, names, 48 dp). Screen reader on a device is P6-05 |
| P1-39 | P1 hostile review + exit: AUTH-01…28 (per D-007) + RLS-04 (AAL1 half)/RLS-06 | 09§3 | P1-01..38 | BLOCKED-HUMAN | hostile review done (F-008 fixed). Exit NOT met: AUTH-13 fails, AUTH-26 not built, both wait for P1-H1 |
| P1-H1 | Turn CAPTCHA on: Turnstile keys (ENV-SETUP §5), widget hostname, Supabase Attack Protection, `TURNSTILE_SECRET`, app site key; then check log-in, sign-up and reset on a real phone (the web view is not tested on a device) | 07§3 | P0-H3, P0-H7 | BLOCKED-HUMAN | code built 2026-12-25 (D-040); web build checked with Cloudflare's test key |

### P2 — Trips, invites, deep links, roles, map + foreground location
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P2-01 | Migration: `trips`, `trip_members`, `invites` (checks, indexes) + `is_active_member`/`is_leader` (moved from P1-03, D-020) + RLS (no client DELETE; role/owner via RPC only) | 06§3,7 | P1-03 | DONE | migration 20261224130000_trips.sql; 110_trips.test.sql (28) |
| P2-02 | pgTAP RLS-01/02/03/09 + escalation (`role`,`owner_id`,`state` updates denied), removed/banned denied | 07§4 | P2-01 | DONE | 110 (role/owner/state updates denied, removed member, cross-trip); trips.itest.ts RLS-01/11 |
| P2-03 | RPC `create_trip` (bounds F-06, owner membership atomic) + tests | F-06 | P2-01 | DONE | create_trip; 120_trip_actions.test.sql bounds; trips.itest.ts F-06 |
| P2-04 | Invite codes: Crockford base32 ×8 CSPRNG, SHA-256 hash; RPC create/revoke/list (≤10/trip) + tests | F-07, 02§3.5 | P2-01 | DONE | create/list/revoke_invite; 120 (format, hash only, 48 h, max 10) |
| P2-05 | Edge `trip-join`: JWT+twofa, Zod code, 10/h/user, expiry/max-uses/revoke/ban/cap, identical INVITE_INVALID, atomic last slot + Deno tests (EDGE-20/21/23, VAPT-15) | 02§4 | P2-04, P1-08 | DONE | trip-join handler_test (6); trips.itest.ts EDGE-20/21/23 |
| P2-06 | RPCs promote/demote, kick, ban, transfer owner, leave (last-owner blocked) + pgTAP (EDGE-22) | F-08 | P2-02 | DONE | set_member_role/remove_member/transfer_ownership/leave_trip; 120 EDGE-22. No unban |
| P2-07 | RPCs `start_trip` / `end_trip` (leader; purge_after) + lifecycle pgTAP | 06§8 | P2-02 | DONE | start_trip/end_trip; 120 lifecycle |
| P2-08 | TanStack Query + Zustand setup; API layer with Zod-parsed responses; error-envelope mapper | 02§1,4 | P1-15 | DONE | TanStack Query, Zod-parsed responses, error words mapped (features/trips); no Zustand needed (D-034) |
| P2-09 | S10 Home (Active/Upcoming/Past, empty state, FAB create/join) | S10 | P2-08, P2-03 | DONE | Home: active/upcoming/past, empty, error + retry, create/join; trips.test.tsx |
| P2-10 | S11 Create trip (RHF+Zod; destination pin placeholder until map) | F-06 | P2-09 | DONE | name, label, optional map pin and start time; trip-settings.test.tsx. Pin and date picker on a real phone: see P2-M1 |
| P2-11 | S12 Join trip (code entry) + error states | F-07 | P2-05 | DONE | join screen with error states; trips.test.tsx; web preview against local server |
| P2-12 | Deep links: intentFilters, `convoy://join/<code>` handler, Zod, guard return-to-path, EDGE-25 tests | 09§11 | P2-11, P1-20 | BLOCKED-HUMAN | convoy:// links: confirm-before-join screen, kept through sign-in, invalid codes refused; join-link.test.tsx, web preview. https App Links need a domain + assetlinks.json (ENV-SETUP §11) |
| P2-13 | S17 Invite sheet (code, link, QR, share) + invite management | S17 | P2-04 | DONE | code, link, QR, share, expiry and use limits, list, revoke; join-link.test.tsx. QR not yet scanned by a camera (P2-M1) |
| P2-14 | S14 Members tab (role badges, leader actions) | S14 | P2-06 | DONE | roster with roles; promote, demote, transfer, remove, ban with confirm; trips.test.tsx |
| P2-15 | S17 Trip settings (name, thresholds, end/leave) | S17 | P2-07 | DONE | settings screen: name, place, pin, thresholds, rider limit; 150 pgTAP, trip-features.itest.ts. End/leave stay on the trip screen. Thresholds are not used until alerts exist (P3) |
| P2-16 | Decision gate + MapLibre integration (tile provider, light/dark style, attribution) → DECISIONS; needs dev build | 02§11, 04§7 | P0-01 | DONE | react-native-maps 1.29.11 instead of MapLibre so the app runs in Expo Go (D-035); light/dark follows the app |
| P2-17 | Foreground location service + permission pre-prompt + denied state | 04§6 | P2-16 | DONE | explains first, then asks; denied, location off and settings states; map.test.tsx. Real phone: BLOCKED-HUMAN (ENV-SETUP §1b) |
| P2-18 | S13 Map v1: own marker, follow-me/fit-all/locate, status pill, roster sheet shell | S13 | P2-17 | BLOCKED-HUMAN | own position, follow, destination marker, show all, rider list; map.test.tsx. Other riders' positions come with P3. Draggable sheet not built. Real phone: P2-M1 |
| P2-19 | S20 Profile + avatar (private bucket, own-path policy) + peer-safe view; pgTAP RLS-07/08 | F-05 | P1-05 | DONE | profile screen, private avatar bucket, roster carries the picture; 140 pgTAP (19), trip-features.itest.ts, mutation control, web preview upload (D-038) |
| P2-20 | Component + both-theme + a11y tests S10–S14, S17, S20 | 07§1 | P2-18 | DONE | screens.test.tsx: every trip screen, profile and join link in both themes |
| P2-21 | P2 hostile review + exit (F-06…F-09 tests) | 09§3 | P2-01..20 | BLOCKED-HUMAN | self-review done (accepted items in D-038). F-09 is only partly met until live sharing (P3) and a real phone check (P2-M1) |
| P2-M1 | Owner phone check of the trip features in Expo Go (ENV-SETUP §1b): choose a profile photo; set a start time; place the destination pin; open the map and press Show all; make an invite and scan its QR code with a second phone; join from it | 07§13 | P2-19 | BLOCKED-HUMAN | |

### P3 — Realtime, rally, status, alerts, SOS, push
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P3-01 | Migration `location_latest` + RLS (ghost/paused hidden) + pgTAP | 06§4,7 | P2-01 | TODO | |
| P3-02 | Migration `realtime.messages` policies (private channels) + pgTAP RLS-04/05 (removed member, other topics) | 06§7, 05§4 | P2-02 | TODO | |
| P3-03 | RPC `upsert_location_latest` (seq LWW, plausibility, active trip, 15 s throttle) + pgTAP (EDGE-02/03/05) | 03§3.2 | P3-01 | TODO | |
| P3-04 | Realtime client: private channel, Broadcast `pos` with Zod PosSchema, Presence, reconnect, polling fallback after 15 s | 09§9.3, 05§10 | P3-02 | TODO | |
| P3-05 | Roster state machine (live / slow>30 s / offline>120 s / hidden / stopped) + RosterRow a11y labels + tests | 03§6, 04§8 | P3-04 | TODO | |
| P3-06 | Map markers (member, state ring, heading, stale dashed, clustering >15) + perf harness 30 markers | 04§7, PERF-02 | P3-05, P2-18 | TODO | |
| P3-07 | Quick status F-11 (RPC + chips + roster) | F-11 | P3-05 | TODO | |
| P3-08 | Migration `rally_points`, `rally_arrivals` + RLS + RPCs (≤50/trip, expiry 6 h, dup) + pgTAP | F-10 | P2-02 | TODO | |
| P3-09 | S15 Rally UI (+Rally, long-press, "I'm here", banner distance) | F-10 | P3-08, P3-06 | TODO | |
| P3-10 | Migration `alerts`, `member_alert_state` + `evaluate_falling_behind` trigger (hysteresis, cooldown, leader/centroid) + pgTAP boundaries ±1 m/±1 s (EDGE-42) | F-12 | P3-03 | TODO | |
| P3-11 | `flag_signal_lost` (pg_cron) + 300 s leader alert once + pgTAP | F-13 | P3-10 | TODO | |
| P3-12 | Migration `sos_events`, `sos_acks` + RPCs (member of active trip, 3/h, cancel window, ack, resolve) + audit + pgTAP (EDGE-40, VAPT-16) | F-14 | P2-02 | TODO | |
| P3-13 | SOS UI: HoldButton 2 s + haptics, 5 s undo, recipient full-screen alert, Ack/Navigate/Call, copy "does not call emergency services" | US-03 | P3-12 | TODO | |
| P3-14 | S16 Alerts timeline + acknowledge | S16 | P3-10, P3-12 | TODO | |
| P3-15 | `device_tokens` migration + RLS; register after 2FA; Android channels (sos/alerts/rally/social); per-type prefs | F-16, 02§3.4 | P2-08 | TODO | |
| P3-16 | Edge `notify`: webhook secret/HMAC, ids-only payload, SOS high priority, prune DeviceNotRegistered, dedupe by alert_id + Deno tests | 09§10 | P3-15, P1-08 | TODO | |
| P3-17 | DB webhooks (pg_net) on `alerts`/`sos_events`/rally → `notify` | 06§8 | P3-16 | TODO | |
| P3-18 | Component + both-theme + a11y tests S13–S16, accidental-SOS tests | 07§1 | P3-14 | TODO | |
| P3-19 | P3 hostile review + exit (F-10…F-16; VAPT-10/11 subset) | 09§3 | P3-01..18 | TODO | |

### P4 — Background location, adaptive sampling, offline queue, history/replay
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P4-01 | SQLite queue module (monotonic seq, 5 000/24 h caps, SOS priority) + tests | 05§6, F-15 | P0-03 | TODO | |
| P4-02 | Migration `location_breadcrumbs` (partitioned) + `create_partitions` cron + RLS + pgTAP | 06§4,8 | P2-02 | TODO | |
| P4-03 | RPC `ingest_points` (≤20, validation, accuracy/null-island/NaN, `recorded_at` ≤ now+5 min, ON CONFLICT DO NOTHING) + pgTAP (EDGE-03/05/24) | 03§3.2 | P4-02, P3-03 | TODO | |
| P4-04 | Queue flusher: oldest-first batches, backoff, 4xx drop, 5xx retry, SOS first/10 s retry, offline badge | 03§10 | P4-01, P4-03 | TODO | |
| P4-05 | Background-location prominent disclosure (before OS prompt), accept/decline, foreground-only mode, `background_location` consent | 04§6, PRIV-01/02 | P2-17, P1-26 | TODO | |
| P4-06 | Background task + foreground service notification (Pause/Stop) + start/stop sharing | 09§9.1 | P4-04, P4-05 | TODO | |
| P4-07 | Adaptive sampling controller (speed/battery/motion brackets) + unit tests | 02§3.2 | P4-06 | TODO | |
| P4-08 | Breadcrumb batching client (30 s / 50 m, ≤20) + accuracy filter | 02§3.2 | P4-04 | TODO | |
| P4-09 | EDGE-01…13 handling + tests (GPS off, perm revoked, low storage, reboot resume, multi-device, antimeridian) | 07§6 | P4-06 | TODO | |
| P4-10 | OEM battery-killer guidance screen | EDGE-07 | P4-06 | TODO | |
| P4-11 | S18 History + S19 Replay (polyline, 1×/4×/16×, scrubber, member toggles) + GPX accuracy test | F-17 | P4-02, P4-03 | TODO | |
| P4-12 | Offline/consistency tests: ordering, idempotency, trip-ended-while-offline UX | US-05 | P4-04 | TODO | |
| P4-13 | Real-device background / OEM-kill / 8 h battery soak (PERF-06) — manual script in `docs/manual-tests/` | 07§7 | P4-06 | BLOCKED-HUMAN | |
| P4-14 | P4 hostile review + exit (EDGE-01…13 automated parts) | 09§3 | P4-01..12 | TODO | |

### P5 — Privacy, deletion/export, devices, hardening (docs 07 §10, 08)
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P5-01 | Ghost mode (F-20): flag, stop task ≤5 s, "Hidden" presence, RLS hides + tests (PRIV-03) | F-20 | P4-06 | TODO | |
| P5-02 | Precision `approx` (client rounds ~500 m before send) + foreground-only sharing + tests | F-20 | P4-06 | TODO | |
| P5-03 | Retention setting 0/7/30 + `purge_expired` cron (breadcrumbs, OTP>24 h, rate_limits, trusted devices, rallies), idempotent + pgTAP (PRIV-08, EDGE-50); also purge unconfirmed accounts older than 24 h | 06§8 | P4-02 | TODO |  |
| P5-04 | S23 Privacy controls UI | S23 | P5-01..03 | TODO | |
| P5-05 | Edge `account-delete` (password + fresh OTP, soft-disable, revoke sessions, email) + Deno tests (AUTH-23) | F-21 | P1-13 | TODO | |
| P5-06 | `process_deletions` cron (cascade erase, anonymise SOS/audit, hashed consent_records, storage) + DB-scan test (PRIV-05, EDGE-34) | 06§8,10 | P5-05 | TODO | |
| P5-07 | Edge `data-export` (fresh OTP, JSON+GPX ZIP, streamed, capped, 24 h signed URL, own data only) + tests (PRIV-04, EDGE-51) | F-21 | P1-13 | TODO | |
| P5-08 | S26 Delete/Export UI (summary, typed DELETE, FLAG_SECURE) | S26 | P5-05, P5-07 | TODO | |
| P5-09 | S24 Devices & sessions (list, sign out others, revoke trusted) + AUTH-15/21 end-to-end | F-22 | P1-13 | TODO | |
| P5-10 | Email-change flow (OTP to old + new, trusted-device policy) — AUTH-22, EDGE-33 | 07§3 | P1-13 | TODO | |
| P5-11 | S27 Update-required / Maintenance via `app_config` + tests | S27 | P1-01 | TODO | |
| P5-12 | Abuse controls: in-app report/block, no silent add, persistent sharing indicator verified (VAPT-34) | 08§2.5 | P4-06 | TODO | |
| P5-13 | Sentry + analytics with PII scrubbing (`beforeSend`), opt-out; tests (PRIV-07) | 01§9 | P0-H4 (can stub) | TODO | |
| P5-14 | Mobile hardening M-01…M-04 (debuggable, allowBackup, R8, Hermes/no sourcemaps) config + tests | 07§10 | P0-06 | TODO | |
| P5-15 | `network_security_config`, cleartext off, TLS ≥1.2 (M-06); pinning decision + rotation plan (M-07) | 07§10 | P0-06 | TODO | |
| P5-16 | FLAG_SECURE all sensitive screens, tapjacking filter, no auto-clipboard, no WebView (M-09, M-13, M-14; D-008) | 07§10 | P1-29 | TODO | |
| P5-17 | Exported components / intent filter audit (M-10), optional biometric lock (M-11), root/emulator signal logging (M-12) | 07§10 | P2-12 | TODO | |
| P5-18 | Bundle scan (service_role, key entropy) in CI — M-05, RLS-10 | 07§4,10 | P0-07 | TODO | |
| P5-19 | Edge Function 20-control checklist (API-01…20) — automated tests across all functions | 08§4 | P3-16, P5-07 | TODO | |
| P5-20 | RLS fuzz matrix + PostgREST filter tricks (RLS-11) + SECURITY DEFINER lint (RLS-09) + CI re-run after each migration (RLS-12) | 07§4 | P3-19 | TODO | |
| P5-21 | Scripted VAPT-01/02/03/07/08/09/10/11 against local stack | 08§9.5 | P3-19 | TODO | |
| P5-22 | Scripted VAPT-12…17 business-logic/input abuse against local stack | 08§9.5 | P3-19 | TODO | |
| P5-23 | Supply chain evidence CI-01…10: audit/OSV gate, license check, install-script audit, lockfiles | 07§2 | P0-13 | TODO | |
| P5-24 | Audit events (LOG-01) + alert queries + log-hygiene tests (no PII/coords) (LOG-03, PRIV-07) | 08§8 | P1-08 | TODO | |
| P5-25 | Security docs: incident runbooks, breach-notice template, secret-rotation runbook, security.txt, residual-risk register | 08§8, 11§10 | — | TODO | |
| P5-26 | Fix findings from P5 hostile review (Critical/High first) + regression tests | 07§15 | P5-01..25 | TODO | |
| P5-27 | Infra/config INF-01…12 on real Supabase/GitHub/DNS (SSO+MFA, SPF/DKIM/DMARC, backups/PITR, branch protection…) | 08§7 | P0-H1, P0-H2 | BLOCKED-HUMAN | |
| P5-28 | External VAPT tooling on real build (ZAP, MobSF, Burp, Frida, jwt_tool) per 08§9 | 08§9 | P0-H1, P0-H5 | BLOCKED-HUMAN | |
| P5-29 | P5 exit check (PRIV, hardening, automated VAPT subset) | 09§3 | P5-01..26 | TODO | |

### P6 — Perf/load, accessibility, store assets, readiness report
| ID | Task | Source | Deps | Status | Evidence |
|---|---|---|---|---|---|
| P6-01 | k6 scripts `load/` (HTTP, Realtime, OTP burst, `location_latest` 300/s) PERF-03/04/05 — runnable locally | 07§7 | P5-29 | TODO | |
| P6-02 | DB perf: EXPLAIN ANALYZE roster + falling-behind @50 members; synthetic 50 M breadcrumbs PERF-07 | 06§9 | P5-29 | TODO | |
| P6-03 | Edge cold-start measurement script PERF-08 | 07§7 | P5-29 | TODO | |
| P6-04 | PERF-01/02 profiling harness + manual device doc | 07§7 | P3-06 | TODO | |
| P6-05 | Accessibility pass: contrast CI both themes, 48 dp audit, reduce-motion, 200 % text snapshots | 04§8 | P5-29 | TODO | |
| P6-06 | Visual regression S02,S06,S07,S10,S13,S21 × light/dark × 3 font scales | 04§12 | P6-05 | TODO | |
| P6-07 | Maestro flows `.maestro/` (login+OTP, create trip, join, SOS) | 09§17 | P5-29 | TODO | |
| P6-08 | Chaos/resilience tests (hook failure fail-closed, polling fallback, retries, clock skew) | 07§8 | P5-29 | TODO | |
| P6-09 | Store-asset + Play checklists: icon/splash/notification icon, Data Safety diff (PRIV-09), background-location declaration script, deletion web page | 09§18, 10 | P5-29 | TODO | |
| P6-10 | Fill `docs/10-ProductionReadiness-Report.md` with real evidence | 10 | P6-01..09 | TODO | |
| P6-11 | Real SMTP deliverability + SPF/DKIM/DMARC headers + secondary provider failover | 10§2.2 | P0-H2 | BLOCKED-HUMAN | |
| P6-12 | Real-device matrix, E2E on emulator + 3 devices, load at 2× on staging | 10§2.4-2.5 | P5-28 | BLOCKED-HUMAN | |
| P6-13 | Lawyer review of legal drafts + placeholders; Play Console, closed testing, store submission | 10§2.3,2.7 | P6-09 | BLOCKED-HUMAN | |
| P6-14 | Tabletop exercise, restore drill, monitoring/uptime/cost alerts live | 10§2.6 | P5-27 | BLOCKED-HUMAN | |
| P6-15 | Final scorecard reconciliation + honest GO/NO-GO statement | 10§6 | P6-10 | TODO | |

## 2. Cycle log
| Cycle | Date | Task | What changed | Gates run | Result | Next |
|---|---|---|---|---|---|---|
| 1 | 2026-10-23 | P0-01 Expo scaffold | Plan: scaffold template in scratchpad, keep needed deps only, pin exact, root `app/`, strict TS. Created package.json, tsconfig.json, app.json, .npmrc, app/_layout.tsx, app/index.tsx, assets/images (5 icons). Hostile review: no secrets, no AI, no service_role; placeholder screen has no hardcoded colours | typecheck PASS, expo-doctor 20/20 PASS, expo export android PASS; lint/test/supabase gates n/a yet (P0-02/03/08); npm audit FAIL 19 High (D-013 / F-001) | DONE (F-001 accepted) | P0-02 |
| 2 | 2026-10-23 | P0-02 ESLint+Prettier | eslint 9.39.5 (flat; eslint-config-expo 58.0.4, eslint-plugin-security 4.2.0, prettier 3.9.10); rules: complexity 10, no-console, no-eval, no-explicit-any, no hardcoded colours, no service_role; added react-dom 19.3.0 (peer, avoids ERESOLVE); npm 12 blocks install scripts (unrs-resolver), lint works without it | lint PASS, lint:selftest PASS, format:check PASS, typecheck PASS | DONE | P0-03 |
| 3 | 2026-10-23 | P0-03 Jest+RNTL+MSW | Tests written first (red: no config; then red: RNTL 14 render is async). jest.config.js (.mjs transform + ESM allowlist for msw deps; msw 3.0.3 swapped to 2.15.0? no: both ESM-heavy, kept 2.15.0 for stability), jest.setup.ts (MSW server, onUnhandledRequest error), expo-router renderRouter test. .gitattributes eol=lf. Note: shell heredocs halve backslashes - use Write tool for regex-bearing files | test --coverage PASS (100%), lint PASS, typecheck PASS, format:check PASS, lint:selftest PASS | DONE | P0-04 |
| 3b | 2026-10-23 | P0-03 fix-up | Commit 7c03f05 was made while typecheck still failed: my gate chain piped through tail and hid the exit code (TS 6 no longer auto-includes @types -> added compilerOptions.types [jest,node]; RNTL-router pathname via renderRouter result). Added 'npm run verify' (typecheck+lint+format:check+lint:selftest+jest --coverage) and from now on gates are checked by exit code, never through pipes | verify exit=0 (typecheck, lint, format:check, lint:selftest, 4 tests, coverage 100%) | DONE | P0-04 |
| 4 | 2026-10-23 | P0-04 theme + P0-05 contrast | src/theme/{tokens,ThemeProvider,contrast}.ts; layout wraps ThemeProvider (StatusBar/SystemUI follow theme); index uses tokens; async-storage 2.2.0 + zod 4.6.7 + expo-system-ui. RN jest preset mocks useColorScheme (jest.fn) so tests drive it via mockImplementation | npm run verify exit=0: typecheck, lint (0 warn), format, lint:selftest, jest 25 tests, coverage L100/B91 | DONE | P0-06 |
| 5 | 2026-10-23 | P0-06 app.config.ts | app.json -> app.config.ts; deps expo-dev-client/location/task-manager/notifications/secure-store/sqlite/device/build-properties pinned exact via new scripts/pin-exact.cjs (npm run pin / pin:check); verified generated manifest with expo prebuild (android/ git-ignored) | npm run verify exit=0 (35 tests), pin:check OK, expo-doctor 20/20, expo config OK, prebuild manifest inspected | DONE | P0-07 |
| 5b | 2026-10-23 | P0-06 fix-up (honesty) | Commit c275086 was made with verify exit=2 (typecheck: leftover usesCleartextTraffic key) because my commit command did not gate on the exit code, and a scripted text-replace silently did not apply. Fixed; also withdrew a wrong finding (F-003): SYSTEM_ALERT_WINDOW IS stripped when listed in blockedPermissions - confirmed with expo prebuild. Rule from now: commit only via 'npm run verify && git commit' | npm run verify exit=0 (36 tests), prebuild manifest re-inspected | DONE | P0-07 |
| 6 | 2026-10-23 | P0-07 env + secret scan | Added .env.example, supabase/.env.example, scripts/scan-secrets.cjs (9 rules, value-redacting, allowlist), scripts/check-env.cjs (names only, rejects service-role in EXPO_PUBLIC_*, https rule). The scanner immediately caught a service_role mention in my own env example comment (allowlisted for that file only). Note: history scan (trufflehog) not done - repo is new | npm run verify exit=0: 58 tests, lint 0 warn, pin:check, scan:secrets clean | DONE | P0-08 |
| 7 | 2026-10-23 | P0-08 Supabase init (static) | supabase init; config.toml hardened per docs; baseline extensions migration; seed.sql; scanner now ignores env() references. Docker paused so no start/reset yet - honest scope: files + static tests only | npm run verify exit=0 (65 tests) | DONE (static) | P0-10 BLOCKED on P0-09; next unblocked: P0-11/12/13/14/15 |
| 7b | 2026-10-23 | Docs upkeep | CLAUDE.md commands updated (npm run verify, exit-code rule, tooling notes) | none (docs) | DONE | P0-13/14/15 (unblocked), P0-09/11/12 need user |
| 8 | 2026-10-23 | P0-11/12/13/14/15/17 | Installed Deno/gitleaks/Semgrep (approved); Deno shared response helpers + tests; CI workflow + hygiene files; i18n scaffold with key checker; audit gate with expiring allowlist. Backslash-in-shell bug bit again (regex halved) - fixed via Write tool | npm run verify exit=0 (88 tests, lines 100%); deno lint/fmt/test exit=0; gitleaks history clean; semgrep clean; audit:gate OK | DONE | P0-10 (waiting for supabase images to finish pulling), then P0-16 exit check |
| 9 | 2026-10-23 | P0-09/10/16 Phase 0 exit | Docker up; supabase db reset applies the baseline migration; pgTAP RLS guard 5/5; all P0 gates green. Scorecard: RLS-12 and CI-01/03/04/05/07 set WIP with local evidence only (no CI remote) | see P0-16 evidence | DONE | P1-01 (profiles, enums, app_config, consents, audit_log + RLS + pgTAP) |
| 10 | 2026-10-23 | P1-01/02/03/05 DB core | 3 migrations (core tables, security tables, helpers+policies); 4 new pgTAP files (64 assertions); is_2fa_ok fail-closed (D-020). Mutation check proved tests bite | supabase db reset exit 0; supabase test db exit 0 (5 files PASS); npm run verify run before commit | DONE | P1-04 token hook |
| 11 | 2026-12-24 | Fix failing audit + flaky test | Expo patch updates, audit fix, removed unused react-server-dom-webpack, emptied allowlist (expiry test now uses a fixture instead of live allowlist data). Layout test got a 30 s budget (about 2.4 s cold; timed out once on a first run); assertions unchanged. Corrected the scorecard: the earlier updates had never been applied | verify, audit:gate, expo-doctor, semgrep, gitleaks, deno, android export: exit 0; pgTAP 71/71 | DONE | P1-04 |
| 12 | 2026-12-24 | P1-04, 06-12, 14 login 2FA backend | Plan: hook, atomic DB functions, then handlers with fakes, then real end to end. Added token hook, rate limit and OTP functions, otp-send/otp-verify/health, mail sink, integration suite. Fixed F-004. Test bug: a lateral set-returning call ran once, so the guess-limit check was wrong until rewritten as a loop. Edge runtime could not resolve the mail sink by container name | verify, pgTAP 130, Deno 38, integration 13, semgrep, gitleaks, audit:gate: exit 0 | DONE | P1-13 signup/reset codes and trusted device |
| 13 | 2026-12-24 | P1-13 sign-up, reset, trusted device | Plan: database grants, handlers with fakes, then real end to end. Account created unconfirmed; password/name/consent applied with the code; reset is code, one-time token, then password; trusted device tokens hashed; public signup off; fixed F-005 and F-006; equalised public lookups; overall cap on public emails. Updated 040 pgTAP helpers because the hook now requires an amr claim | verify, pgTAP 169, Deno 59, integration 22, semgrep, gitleaks, audit:gate: exit 0 | DONE | P1-15/16 secure storage and validators (app side) |
| 14 | 2026-12-24 | P1-15..31, 40 app login screens | Plan: storage and validators, components from the approved design, auth state and guard, screens, flow tests, real run in web preview. Found and fixed: key-creation race, a guard race that lost the lockout message. record_consents RPC added | verify (145 tests, per-path coverage), pgTAP 176, android export, expo-doctor, audit gate: pass | DONE (P1-19/24/27/29/38 still open) | CAPTCHA, lockout back-off, onboarding, AUTH suites |
| 15 | 2026-12-24 | P1-19, 24, 32..39 finish login | Plan: lockout, remaining AUTH tests, strength/settings/first-run screens, per-screen checks, review. New tests found F-008 (fixed) and F-009 (open). Screen tests found the sign-up form left under Home (guard now clears history). Own test mistakes corrected: a wrong heading, a double render, a header dropped by a helper. AUTH-13 is marked it.failing so it stays visible | verify (172+ tests), pgTAP 196, integration 31, Deno 59, semgrep, contrast, audit gate, android export, expo-doctor: exit 0 | Code done; P1 exit NOT met (CAPTCHA) | P1-H1, or the owner lets P2 start first |
| 16 | 2026-12-24 | P2-01..07 trips server side | Owner chose to start P2 before the P1 exit (D-033). Tables, row security, actions, join function, real-server tests including the last-seat race. 090 pgTAP now reads only its own rows (integration leftovers broke it) | pgTAP 272, Deno 65, integration 36, verify: exit 0 | DONE | P2-08 app data layer and screens |
| 17 | 2026-12-24 | P2-08..15 trip screens | Home list, create, join, trip with riders and leader actions, invites; cache emptied on account change. Review added: share failure handled, no double start, pgTAP that signed-out callers cannot run trip functions. Own mistakes caught by tests: a wrong string key, a duplicate fake rpc | verify, pgTAP 273, Deno 65, integration 36: exit 0; web preview: sign up, create, invite, unknown code | DONE (P2-10/13/15 partly) | P2-12 deep links; map (P2-16..18) needs an Android build |
| 18 | 2026-12-24 | P2-16..18 map in Expo Go | Owner wants no Android tools: react-native-maps replaces MapLibre, own position only (nothing sent), `npm run go`. Expo Go has no background location or Android push, so phases 3+ will need an Expo cloud build | verify exit 0; Android export; Expo Go manifest (SDK 58) and bundle served; local API answers on the Wi-Fi address. Not run on a phone | DONE (P2-18 partly) | Owner tries it on a phone; then P2-12 deep links |
| 19 | 2026-12-24 | Full test and security pass on what is built | Owner asked for every testing and security skill. Hostile server tests, Auth-API attacks, screen edge cases, one independent review, web click-through. Found F-010..F-017 and four UI faults (leader screens reachable by address, stale buttons after a refusal, trips hidden when offline, requests before sign-in). Own mistakes: a race test that passed without the lock (strengthened), one "reproduced" that was a missing import (rerun properly). security-audit used in focused mode; built-in security-review needs a git remote; no device, Playwright not installed | see PROGRESS note | DONE for built features | CAPTCHA keys (F-009, F-011, F-014); a real phone; Supabase new keys (D-036) |
| 20 | 2026-12-24 | P2-10, 12, 13, 15, 18..21 finish trip features | Plan: profile + photo, join links + QR, settings, start time, pin, map extras; tests first; attack storage; click through. A test caught a used link being remembered again (fixed). Storage tests checked by loosening the rules (5 went red) | 303 pgTAP, 92 integration, screen tests both themes, web preview: photo upload, settings, invite, link through sign-up | DONE except phone check and https links | P2-M1; domain |
| 21 | 2026-12-25 | Issue #5: known log-in and account security issues | Plan: tests first; CAPTCHA (F-009/011/014), bind public codes to their request (F-014), one-transaction reset (F-017), decide F-016. Self-review found that a silently dropped resend would have stranded the app's request id; fixed by keeping one id across resends, with tests. Two tests changed on purpose: the public answer now carries a random id (compared by shape) and the app env list gained TURNSTILE_BASE_URL | Jest 262, Deno 76, typecheck, lint, semgrep, gitleaks, audit gate, expo-doctor, Android and web export: pass; web widget got a test token. pgTAP and integration: NOT run (Docker off) | BLOCKED on database tests | run them in CI or locally |
| 0 | 2026-10-23 | Loop bootstrap | Read all 14 docs; moved them to `docs/`; `git init`; created CLAUDE.md, PROGRESS.md, DECISIONS.md, SECURITY-SCORECARD.md, ENV-SETUP.md, .gitignore | none applicable (docs only); env probe: Docker paused, deno/gitleaks/semgrep/java/adb missing | DONE | P0-01 |

## 3. Open findings
| ID | Severity | Description | Status |
|---|---|---|---|
| F-004 | High (auth) | A password-only session (no email code) could change the account password through Supabase Auth, locking the owner out until a reset. Found by probe 2026-12-24; fixed by a database guard (D-024). Regression: 060_password_change_guard.test.sql, password-guard.itest.ts. | CLOSED 2026-12-24 |
| F-006 | High (auth) | Supabase Auth magic-link, emailed-code and recovery routes gave a session without the password; the login code then goes to the same mailbox, so mailbox access alone opened the account. Confirmed by probe 2026-12-24; the token hook now requires a password session (D-026). Regression: first-factor.itest.ts, 040 pgTAP. | CLOSED 2026-12-24 |
| F-005 | Medium (auth) | Sign-out did not revoke the second factor. Fixed by a trigger on session removal (070 pgTAP, signup-reset.itest.ts). | CLOSED 2026-12-24 |
| F-008 | High (token theft) | Reusing an old refresh token revoked the tokens but left the session and its second factor valid (AUTH-15). Fixed by a database trigger (D-032). Regression: 100_refresh_reuse.test.sql, auth-suite AUTH-15. | CLOSED 2026-12-24 (verify again on the hosted project) |
| F-009 | Medium (account enumeration) | A failed log-in takes about 70 ms for a registered email and 10 ms for an unknown one: Supabase Auth hashes only for existing accounts, and clients call it directly. Mitigation: CAPTCHA (built, D-040, off until keys are set) and Auth rate limits; neither removes the difference. Test: auth-suite AUTH-13 (it.failing). | OPEN (mitigation built, not enabled) |
| F-010 | **High** (account takeover) | With only the password, a PKCE email change plus one click on the link in the old mailbox (a mail scanner is enough) moved the account and its sign-in codes to the attacker; no session is issued, so the token hook never ran. Found by independent review, reproduced, fixed by a database guard (D-037). Regression: 130_account_guards.test.sql, vapt.itest.ts. | CLOSED 2026-12-24 |
| F-011 | Medium (account enumeration) | `POST /auth/v1/otp` with `create_user:false` answers 200 for a registered email and 422 for an unknown one. Clients call Supabase Auth directly, so app code cannot close it; CAPTCHA (D-040) makes each probe cost a solved check once enabled. | OPEN (mitigation built, not enabled) |
| F-012 | Medium (abuse of our mail) | The caller's User-Agent text was repeated in code and notice emails, so anyone could put their own sentence and bare domain into a Convoy email. Now a fixed device label. email_test.ts. | CLOSED 2026-12-24 |
| F-013 | Medium (access after removal) | Invite codes made by a banned, removed or demoted leader kept working. A trigger revokes them. attack.itest.ts. | CLOSED 2026-12-24 |
| F-014 | Medium (denial of sign-in) | A stranger knowing an email could use up its code allowance and reset attempts. Separate public and signed-in allowances (2026-12-24). 2026-12-25 (D-041): a public code answers only to the request that asked for it, so guesses cannot burn it and a newer request cannot cancel it. Left: a stranger can still use up the five public requests an hour for an address; CAPTCHA (D-040) makes each one cost a solved check once enabled. | CLOSED except the hourly allowance |
| F-015 | Low (input validation) | Names made only of line breaks or invisible characters were accepted, a trip could start at `infinity`, a trip name could be padded without limit, and a missing role returned a raw database error. attack.itest.ts. | CLOSED 2026-12-24 |
| F-016 | Low | A password-only session can sign the owner out everywhere (global sign-out, or a password change that is refused but still ends other sessions). Supabase Auth behaviour; reproduced. Not fixable from this code base: a database rule cannot tell who asked for the sign-out, and refusing the password write loudly could break log-in when Auth re-hashes. Needs the password already; the owner signs in again or resets. | ACCEPTED 2026-12-25 |
| F-017 | Low (race, from review, not reproduced) | Someone holding the old password could try to use up the one-time password-change grant while the owner resets. The grant now exists only inside the transaction that changes the password (D-041). Regression: 160_code_requests_and_reset.test.sql. | FIXED 2026-12-25, database tests not yet run |
| F-007 | High (SCA), accepted until 2027-01-24 | `domutils` advisories via `react-native-svg` -> `css-select`; no compatible patch; not in the Android bundle (D-030). | OPEN (accepted) |
| F-002 | Low (a11y) | Documented `border` token is 1.25-1.56:1 (fails WCAG 1.4.11 if used as an input outline). Mitigation D-015: inputs use `textMuted` outline; verify in P1-17 and P6-05. | OPEN |
| F-001 | High/Critical (SCA) | Build-tooling advisories (D-013), plus new ones found 2026-12-24. Patched or removed, see D-021. 20 moderate remain. | CLOSED 2026-12-24 |

## 4. Deviations
See `DECISIONS.md` (D-001…D-041). Notable: D-007 (phase scoping of AUTH-22/23, RLS-04), D-008 (CAPTCHA vs "no WebView").
