# SECURITY-SCORECARD.md

Source: docs/07 §14 and docs/10 §3. **Pass = 1, Fail = 0.** Score = Σ(domain pass-rate × weight). Release gate: **100/100 and zero open Critical/High** (Medium only with a dated fix plan). "100/100" means every control passes with evidence — not that the system is unhackable (docs/08 §11 residual risks stay accepted/documented).

Status: `TODO` (not started) · `WIP` · `PASS` (evidence = test file + test name + commit) · `FAIL` · `BLOCKED-HUMAN` (needs real infra/devices; never counted as pass).

## Summary (update every time a control changes)
| Domain | Controls | Passed | Weight | Score |
|---|---|---|---|---|
| Authentication + 2FA (AUTH) | 28 | 20 | 20 | 14.29 |
| Authorization/RLS (RLS) | 12 | 3 | 20 | 5.00 |
| API/Edge security (API) | 20 | 0 | 15 | 0.00 |
| Mobile hardening (M) | 14 | 2 | 15 | 2.14 |
| Privacy/data protection (PRIV) | 10 | 2 | 10 | 2.00 |
| Supply chain/CI (CI) | 10 | 0 | 5 | 0.00 |
| Infra/config (INF) | 12 | 0 | 5 | 0.00 |
| Logging/monitoring/IR (LOG) | 8 | 0 | 5 | 0.00 |
| Pentest (VAPT-01…34; 0 open Critical/High) | 34 | 0 | 5 | 0.00 |
| **Total** | | | **100** | **23.43 / 100** |

Open Critical/High findings: **0** (F-008 fixed; F-009 Medium open; no VAPT yet). Last updated: 2026-12-24.

## AUTH — Authentication + 2FA (07 §3)
| ID | Control | Task | Status | Evidence (test file :: test name · commit) |
|---|---|---|---|---|
| AUTH-01 | Valid signup: unconfirmed until OTP; consent rows created | PASS | signup-reset.itest.ts: unconfirmed until the code; consent rows created |
| AUTH-02 | Existing email signup: neutral response, owner notified | PASS | signup-reset.itest.ts + public_test: identical answer, owner notified |
| AUTH-03 | Weak/breached password rejected | P1-19 | PASS | password_test.ts and public_test: short, long, common and breached refused server side (breach service faked) |
| AUTH-04 | AAL1 session: protected selects 0 rows, writes denied | P1-05/35 | PASS | auth-suite.itest.ts AUTH-04: no table returns rows or accepts writes before the code |
| AUTH-05 | OTP correct → `session_2fa`, refresh → `twofa=true` | P1-12/35 | PASS | otp-functions.itest.ts: code, verify, refresh => twofa=true, own row visible |
| AUTH-06 | OTP wrong ×5 → locked, audit | P1-12/35 | PASS | handler_test + otp-functions.itest.ts lock and audit; flows.test.tsx returns to log in |
| AUTH-07 | OTP expired (10 min + 1 s) rejected; resend works | P1-12/35 | PASS | auth-suite.itest.ts AUTH-07: expired refused, new code works |
| AUTH-08 | OTP reuse rejected | P1-12/35 | PASS | otp-functions.itest.ts second verify refused; 050 pgTAP consume once |
| AUTH-09 | OTP of another user/purpose rejected | P1-12/35 | PASS | otp-verify handler_test AUTH-09; 050 pgTAP wrong user/purpose |
| AUTH-10 | Resend < 60 s → 429 + `retry_after` | P1-10/35 | PASS | otp-functions.itest.ts immediate resend => 429 retry_after |
| AUTH-11 | > 5 sends/hour → 429 + audit | P1-10/35 | PASS | 050 pgTAP 6th send in an hour refused; otp-send handler_test audit |
| AUTH-12 | Concurrent OTP requests: only newest valid, no double verify | P1-07/35 | PASS | auth-db.itest.ts 10 parallel sends => one live challenge, one consume |
| AUTH-13 | Timing: valid vs invalid email within noise (n ≥ 200) | P1-32/36 | FAIL | auth-suite.itest.ts AUTH-13 (it.failing): about 70 ms vs 10 ms, finding F-009 |
| AUTH-14 | Brute-force 1 000 codes → locked after 5 | P1-36 | PASS | auth-db.itest.ts 30 parallel guesses => 5 counted; handler_test lock |
| AUTH-15 | Refresh-token reuse → family + `session_2fa` revoked | P1-36, P5-09 | PASS | auth-suite.itest.ts AUTH-15 + 100_refresh_reuse.test.sql (local; see D-032) |
| AUTH-16 | Password reset revokes sessions + trusted devices; email notice | P1-31/36 | PASS | signup-reset.itest.ts: code, one-time token, all sessions refused afterwards, notice mailed |
| AUTH-17 | Trusted device skips login OTP only; sensitive actions still need OTP | P1-13/36 | WIP | trusted device replaces only the login code; sensitive functions arrive in P5 |
| AUTH-18 | Trusted device revoked/expired/other account denied | P1-13/36 | PASS | 070 pgTAP revoked/expired/other user; signup-reset.itest.ts stranger refused |
| AUTH-19 | Tampered JWT `twofa:true` → 401 | P1-36 | PASS | auth-db.itest.ts edited token => 401 |
| AUTH-20 | Forged `session_id` claim rejected | P1-36 | PASS | auth-suite.itest.ts AUTH-20: changed session_id rejected |
| AUTH-21 | Logout sets `revoked_at`; token unusable immediately | P1-37, P5-09 | PASS | 070 pgTAP + signup-reset.itest.ts: sign-out revokes the session; is_2fa_ok refuses at once |
| AUTH-22 | Email change: OTP to old and new address (D-007: end-to-end in P5) | P5-10 | WIP | code level proven (auth-suite AUTH-22/23, D-007); end to end in P5 |
| AUTH-23 | Account deletion: password + fresh OTP (D-007: end-to-end in P5) | P5-05 | WIP | code level proven (auth-suite AUTH-22/23, D-007); end to end in P5 |
| AUTH-24 | OTP email: no code link, device/time/IP-region; SPF/DKIM/DMARC (DNS part BLOCKED-HUMAN) | P1-11, P6-11 | WIP | content tests pass; SPF/DKIM/DMARC need a real domain (P6-11) |
| AUTH-25 | SMTP failure: retry UX, no code leaked, alert fired | P1-10/37 | WIP | server side tested (502, no code, challenge retired); client retry UX and alerting pending |
| AUTH-26 | CAPTCHA required after 3 failures; invalid token rejected server-side | P1-29/37 | BLOCKED-HUMAN | built, on every log-in rather than after 3 failures (D-040); captcha_test.ts, otp-send public_test.ts, flows.test.tsx. Needs real keys and a check against a CAPTCHA-enabled Auth server (P1-H1) |
| AUTH-27 | Session absolute/idle timeouts enforced | P1-37 | WIP | enforced locally (auth-suite AUTH-27); hosted needs Pro plan (D-031) |
| AUTH-28 | Device clock ±1 day: OTP/tokens validated server-side only | P1-37 | PASS | flows.test.tsx AUTH-28: device clock +1 day changes nothing server side; expiry is checked in the database (050 pgTAP) |

## RLS — Authorization (07 §4)
| ID | Control | Task | Status | Evidence |
|---|---|---|---|---|
| RLS-01 | Member of trip A cannot read trip B rows (all tables) | P2-02 | WIP | 110_trips.test.sql + trips.itest.ts for trip tables; location tables come later |
| RLS-02 | Cannot insert breadcrumbs as another user | P4-02 | TODO | |
| RLS-03 | Member cannot promote self | P2-02 | PASS | 110_trips.test.sql (role update denied) + 120 (member cannot promote) |
| RLS-04 | Removed member loses Realtime access (reconnect) — AAL1 half P1, full P3 (D-007) | P1-39, P3-02 | TODO | |
| RLS-05 | Realtime: subscribe/publish to `trip:<other>` denied | P3-02 | TODO | |
| RLS-06 | `otp_challenges`, `session_2fa`, `rate_limits`, `audit_log` unreachable by client roles | P1-02 | PASS | supabase/tests/database/020_security_tables.test.sql (pgTAP run 2026-12-24, 71/71): authenticated with a twofa claim and anon are denied on otp_challenges, session_2fa, rate_limits, audit_log |
| RLS-07 | Emergency contact never readable by peers (safe view) | P1-05, P2-19 | PASS | 110_trips.test.sql roster has safe columns only; trips.itest.ts peer profile read is empty |
| RLS-08 | Storage avatars: write own path only | P2-19 | TODO | |
| RLS-09 | SECURITY DEFINER functions set `search_path`, no injection | P1-03, P5-20 | WIP | 001_definer_guard.test.sql; final sign-off in P5-20 |
| RLS-10 | `service_role` absent from app bundle | P5-18 | TODO | |
| RLS-11 | PostgREST filter tricks cannot bypass policies | P5-20 | WIP | trips.itest.ts filter and embed attempts on trip tables; full pass in P5-20 |
| RLS-12 | Policies re-tested after every migration (CI) | P0-10, P5-20 | WIP | 000_rls_guard.test.sql guards every public table; CI run pending P0-H8 |

## API — Edge Function checklist (08 §4; each applies to every function)
| ID | Control | Status | Evidence |
|---|---|---|---|
| API-01 | JWT verified in every function | TODO | |
| API-02 | Input schema (Zod) | TODO | |
| API-03 | Method allowlist | TODO | |
| API-04 | Constant-time compares | TODO | |
| API-05 | Generic errors | TODO | |
| API-06 | No secrets in logs | TODO | |
| API-07 | Rate limit | TODO | |
| API-08 | Idempotency keys | TODO | |
| API-09 | Timeouts | TODO | |
| API-10 | Least-privilege DB access (service role only inside function, never returned) | TODO | |
| API-11 | Parameterized queries | TODO | |
| API-12 | SMTP creds from secrets | TODO | |
| API-13 | HMAC pepper from secrets | TODO | |
| API-14 | Webhook auth | TODO | |
| API-15 | Size limits (≤ 32 KB, batch ≤ 20) | TODO | |
| API-16 | Replay protection (nonce/challenge id) | TODO | |
| API-17 | Audit events | TODO | |
| API-18 | Error alerting | TODO | |
| API-19 | No open redirects | TODO | |
| API-20 | Dependency pinning (`deno.lock`) | TODO | |
(Tasks: P1-08…13, P2-05, P3-16, P5-05/07, verified collectively in P5-19.)

## M — Mobile hardening (07 §10; mapping in D-006)
| ID | Control | Task | Status | Evidence |
|---|---|---|---|---|
| M-01 | Release `debuggable=false` | P5-14 | TODO | |
| M-02 | `allowBackup=false` | P0-06, P5-14 | TODO | |
| M-03 | R8 minify on | P5-14 | TODO | |
| M-04 | Hermes bytecode; no sourcemaps in APK | P5-14 | TODO | |
| M-05 | No secrets / `service_role` in bundle (scan) | P5-18 | TODO | |
| M-06 | Cleartext disabled; TLS ≥ 1.2; `network_security_config` | P5-15 | TODO | |
| M-07 | Certificate pinning (optional, rotation plan) | P5-15 | TODO | |
| M-08 | Tokens only in Keystore-backed storage; none in logs/clipboard | P1-15 | PASS | secureStorage.test.ts: only ciphertext outside the keystore; device tokens in SecureStore; lint forbids console |
| M-09 | `FLAG_SECURE` on OTP/Login/Delete | P5-16 | WIP | expo-screen-capture on password and code screens; not yet checked on a device |
| M-10 | Minimal exported components; validated intent filters / deep links | P2-12, P5-17 | TODO | |
| M-11 | Biometric app lock (optional) with screen-lock fallback | P5-17 | TODO | |
| M-12 | Root/emulator signals logged | P5-17 | TODO | |
| M-13 | OTP input never reads clipboard automatically | P1-18 | PASS | components.test.tsx: code field has autofill off and the app never reads the clipboard |
| M-14 | No WebView (see D-008) | P5-16 | WIP | one exception, the Turnstile box (D-040): captcha.test.tsx checks what it loads and where it may go |

## PRIV — Privacy (07 §12)
| ID | Control | Task | Status | Evidence |
|---|---|---|---|---|
| PRIV-01 | Background-location disclosure before OS prompt | P4-05 | TODO | |
| PRIV-02 | Decline path works (foreground-only) | P4-05 | TODO | |
| PRIV-03 | Ghost mode stops uploads ≤ 5 s; others see "Hidden" | P5-01 | TODO | |
| PRIV-04 | Export contains all own data, none of others' | P5-07 | TODO | |
| PRIV-05 | Deletion removes all rows + storage objects (DB scan) | P5-06 | TODO | |
| PRIV-06 | Consent versions stored; re-consent on bump | P1-26 | PASS | 080 pgTAP + flows.test.tsx: versioned acceptance and re-consent |
| PRIV-07 | No location/email in analytics, logs, push, Sentry | P3-16, P5-13, P5-24 | TODO | |
| PRIV-08 | Retention jobs honor 0/7/30 | P5-03 | TODO | |
| PRIV-09 | Play Data Safety matches real collection (checklist diff) | P6-09 | TODO | |
| PRIV-10 | Legal docs reachable pre-login + settings, offline | P1-25 | PASS | legal.test.ts (bundled, offline) + flows.test.tsx: reachable before log-in and from settings |

## CI — Supply chain + CI gates (07 §2)
| ID | Control | Task | Status | Evidence |
|---|---|---|---|---|
| CI-01 | Typecheck, lint, format | P0-02/13 | WIP | local npm run verify exit 0; never run in CI (P0-H8) |
| CI-02 | Unit + component + pgTAP + Deno tests | P0-13 | TODO | |
| CI-03 | Coverage thresholds | P0-03 | WIP | local jest coverage thresholds pass; never run in CI |
| CI-04 | gitleaks clean; npm audit/OSV no High+ | P0-07/12, P5-23 | WIP | local gitleaks clean; audit:gate OK with an empty allowlist (D-021); 20 moderate advisories remain |
| CI-05 | Semgrep ruleset clean | P0-12 | WIP | local semgrep clean; never run in CI |
| CI-06 | Migrations apply on clean DB and prod-snapshot copy (snapshot part BLOCKED-HUMAN) | P0-13 | TODO | |
| CI-07 | Contrast + i18n key checks | P0-05/15 | WIP | local contrast and i18n checks pass; never run in CI |
| CI-08 | EAS preview build; MobSF no High (BLOCKED-HUMAN: accounts/build) | P5-28 | TODO | |
| CI-09 | E2E smoke on emulator (needs Android SDK; BLOCKED-HUMAN until installed) | P6-07 | TODO | |
| CI-10 | Bundle size budget | P6-05 | TODO | |

## INF — Infra/config (08 §7) — all require real accounts → BLOCKED-HUMAN (P5-27)
| ID | Control | Status | Evidence |
|---|---|---|---|
| INF-01 | Separate Supabase projects per env; prod SSO + MFA | BLOCKED-HUMAN | |
| INF-02 | Secrets only in Supabase secrets; rotated ≤ 90 days | BLOCKED-HUMAN | |
| INF-03 | DB direct-connection restrictions; pooler for app | BLOCKED-HUMAN | |
| INF-04 | Leaked-password protection + min length enabled | BLOCKED-HUMAN | |
| INF-05 | Email rate limits + CAPTCHA enabled in Auth | BLOCKED-HUMAN | |
| INF-06 | Auth redirect URL allowlist (deep links only) | BLOCKED-HUMAN | |
| INF-07 | Storage buckets private; short-lived signed URLs | TODO (config in repo: P2-19) | |
| INF-08 | Daily backups + PITR + quarterly restore drill | BLOCKED-HUMAN | |
| INF-09 | SPF, DKIM, DMARC, MTA-STS, TLS-RPT | BLOCKED-HUMAN | |
| INF-10 | `security.txt`, `assetlinks.json` over HTTPS | BLOCKED-HUMAN | |
| INF-11 | GitHub branch protection, reviews, signed release commits, secret scanning, Dependabot, 2FA | BLOCKED-HUMAN | |
| INF-12 | Signing keys: offline backup, Play App Signing, limited EAS access | BLOCKED-HUMAN | |

## LOG — Logging/monitoring/IR (08 §8)
| ID | Control | Task | Status | Evidence |
|---|---|---|---|---|
| LOG-01 | `audit_log` events (login fail, OTP, role, invite, SOS, deletion, export) | P5-24 | TODO | |
| LOG-02 | Alert rules (> 20 login failures/5 min, OTP lock spikes, error spikes) | P5-24 (queries) / P6-14 (live) | TODO | |
| LOG-03 | No PII/coordinates in logs; emails hashed | P5-24 | TODO | |
| LOG-04 | Retention 90 d ops / 1 y audit | P5-03 | TODO | |
| LOG-05 | Incident runbook | P5-25 | TODO | |
| LOG-06 | Severity matrix + on-call contact (contact = BLOCKED-HUMAN) | P5-25 | TODO | |
| LOG-07 | Breach-notification template | P5-25 | TODO | |
| LOG-08 | Tabletop exercise | P6-14 | BLOCKED-HUMAN | |

## VAPT (08 §9.5) — scripted subset runs locally (P5-21/22); external-tool and device tests are BLOCKED-HUMAN (P5-28)
Open Critical/High: **0**. Status per ID: all `TODO` (VAPT-01…34). Evidence will be added per row when run.
| IDs | Plan |
|---|---|
| 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11 | Local scripts (P5-21, plus P1-36 for 01–05) |
| 12, 13, 14, 15, 16, 17 | Local scripts (P5-22) |
| 18, 19 | k6 locally (P6-01); production-like limits BLOCKED-HUMAN |
| 20 | Deno statistical test + code review (P1-12) |
| 21, 22, 23, 24, 25, 26, 27 | Real Android build + MobSF/Frida/Burp → BLOCKED-HUMAN (P5-28); config parts (P5-14…17) automated |
| 28 | Push/log scan tests (P3-16, P5-24) |
| 29 | Storage policy tests (P2-19) |
| 30 | Config scan + function error tests (P5-19) |
| 31 | Dependency review (P5-23) |
| 32 | DNS/email spoofing → BLOCKED-HUMAN (P6-11) |
| 33 | Deletion DB scan (P5-06) |
| 34 | Design review + tests (P5-12) |
