# 07 — Security & Testing Plan: Convoy

Goal: every control in this document implemented **and verified by an automated or recorded manual test**, with zero open Critical/High findings at release. Scoring model in §14 feeds 10-ProductionReadiness.

> Honest note: no system can be proven "100% secure". "100/100" here means: **all scored controls pass, all gates green, zero open Critical/High findings, residual risks documented and accepted**. Re-run before every release.

## 1. Test strategy (pyramid)
| Layer | Tooling | Target |
|---|---|---|
| Static analysis | ESLint (+ security plugin), TypeScript strict, Semgrep, gitleaks | 0 errors, 0 secrets |
| Unit | Jest | ≥ 85% lines, ≥ 90% on auth/queue/validators |
| Component | React Native Testing Library | All screens S01–S27 render + key interactions in light and dark |
| Contract | Zod schemas shared; Edge Function Deno tests | 100% endpoints |
| Database | pgTAP (RLS, functions, triggers) | 100% policies positive + negative |
| Integration | Jest + local Supabase (Docker) + MSW | All flows in 03 |
| E2E | Maestro (Android emulator + real device) | Critical paths nightly |
| Performance / load | k6 (HTTP, WebSocket/Realtime), Android Profiler | Budgets in 02 §5 |
| Resilience / chaos | Network shaping, kill switches, fault injection | §8 |
| Security (SAST/DAST/SCA/mobile) | Semgrep, OSV/npm audit, OWASP ZAP, MobSF, Burp, Frida | §9–10, doc 08 |
| Accessibility | TalkBack manual + automated lint + contrast script | WCAG 2.2 AA-aligned |
| Compatibility | Device matrix | §11 |
| Usability / beta | Closed testing ≥ 12 testers | Feedback triage |

## 2. CI quality gates (block merge/release)
1. Typecheck, lint, format.
2. Unit + component + pgTAP + Deno tests pass.
3. Coverage thresholds met.
4. `gitleaks` clean; `npm audit --omit=dev` / OSV: no High/Critical.
5. Semgrep ruleset (React Native, JS security, secrets, SQL) clean.
6. Migrations apply on a clean DB and on a prod-snapshot copy.
7. Contrast + i18n key checks pass.
8. EAS preview build succeeds; MobSF scan: no High.
9. E2E smoke (login+2FA, create trip, live map) green on emulator.
10. Bundle size budget respected.

## 3. Authentication and 2FA test cases (AUTH)
| ID | Case | Expected |
|---|---|---|
| AUTH-01 | Valid signup | Account unconfirmed until OTP; consent rows created |
| AUTH-02 | Existing email signup | Neutral response; no enumeration; notification mail to owner |
| AUTH-03 | Weak/breached password | Rejected with guidance |
| AUTH-04 | Login valid creds, no OTP yet | AAL1 session; **all** protected selects return 0 rows, writes denied |
| AUTH-05 | OTP correct | `session_2fa` row; refresh → `twofa=true`; access granted |
| AUTH-06 | OTP wrong ×5 | Challenge locked; new login required; audit event |
| AUTH-07 | OTP expired (10 min + 1 s) | Rejected; resend works |
| AUTH-08 | OTP reuse | Rejected (single-use) |
| AUTH-09 | OTP from another user/purpose | Rejected |
| AUTH-10 | Resend before 60 s | 429 with `retry_after` |
| AUTH-11 | >5 sends/hour | 429; audit |
| AUTH-12 | Concurrent OTP requests (race) | Only newest challenge valid; no double-verify |
| AUTH-13 | Timing: valid vs invalid email on login/reset | Response time delta within noise (statistical test, n ≥ 200) |
| AUTH-14 | Brute-force 1 000 codes | Locked after 5; entropy 10⁶ vs 5 tries → ≤ 0.0005% |
| AUTH-15 | Refresh token reuse | Session family revoked, `session_2fa` revoked |
| AUTH-16 | Password reset | All sessions + trusted devices revoked; email notice |
| AUTH-17 | Trusted device valid | Skips login OTP only; sensitive actions still require OTP |
| AUTH-18 | Trusted device revoked/expired/stolen on other account | Denied |
| AUTH-19 | JWT tampered `twofa:true` | Signature invalid → 401 |
| AUTH-20 | Forged `session_id` claim | Rejected (signature) |
| AUTH-21 | Logout | `session_2fa.revoked_at` set; token unusable on sensitive tables immediately |
| AUTH-22 | Email change | OTP to old **and** new address |
| AUTH-23 | Account deletion | Password + fresh OTP required |
| AUTH-24 | OTP email content | No link with code, includes device/time/IP-region, SPF/DKIM/DMARC pass |
| AUTH-25 | SMTP failure | User sees retry; no code leaked in logs/response; alert fired |
| AUTH-26 | CAPTCHA required after 3 failures; invalid token rejected | Enforced server-side |
| AUTH-27 | Session absolute/idle timeouts | Enforced |
| AUTH-28 | Clock skew on device (±1 day) | OTP and tokens validated server-side only |

## 4. Authorization / RLS tests (pgTAP) (RLS)
For **every** table: (a) anon denied, (b) authenticated without `twofa` denied, (c) non-member denied, (d) member allowed minimal, (e) leader allowed leader actions, (f) removed/banned member denied immediately, (g) cross-trip access denied, (h) ghost/paused members hidden, (i) privilege escalation via UPDATE of `role`/`owner_id` denied, (j) `with check` prevents writing rows owned by others.
| ID | Case |
|---|---|
| RLS-01 | Member of trip A cannot read trip B rows (all tables) |
| RLS-02 | Member cannot insert breadcrumbs as another user |
| RLS-03 | Member cannot promote self to leader |
| RLS-04 | Removed member loses Realtime channel access (reconnect test) |
| RLS-05 | Realtime: subscribing to `trip:<other>` denied; publishing denied |
| RLS-06 | `otp_challenges`, `session_2fa`, `rate_limits`, `audit_log` unreachable from client roles |
| RLS-07 | Emergency contact never readable by peers (view exposes safe columns only) |
| RLS-08 | Storage avatars: write only own path; read per policy |
| RLS-09 | SECURITY DEFINER functions have `set search_path` and no injection |
| RLS-10 | `service_role` key absent from app bundle (binary string search) |
| RLS-11 | PostgREST filter tricks (`or=`, `select=*`, embedded resources) cannot bypass policies |
| RLS-12 | Policies re-tested after every migration (CI) |

## 5. Functional test matrix (summary; one test per F-ID minimum)
F-01 landing load < 2 s/no permissions · F-02/03/04 per AUTH · F-06 validation bounds (name 3–60, member_limit 2–50) · F-07 expiry/max-uses/revoke/race-join · F-08 role transitions, last-owner leave blocked/transfer · F-09 marker rendering 30/100 members · F-10 expiry/duplicate · F-12 threshold boundaries (±1 m, ±1 s) · F-13 signal-lost timing · F-14 hold/undo/ack/offline-queue · F-15 queue ordering/idempotency · F-16 channels/tokens/pruning · F-17 replay accuracy vs known GPX · F-18 theme persists across restart and map · F-19 re-consent on version bump · F-20 ghost mode ≤ 5 s · F-21 full erase verified by DB scan · F-22 sign-out-others works.

## 6. Edge-case catalogue (EDGE)
**Location and sensors**
- EDGE-01 GPS off mid-trip → banner + queue pauses; resumes on enable.
- EDGE-02 Mock-location/GPS spoofing → server plausibility checks (speed ≤ 120 m/s, jump > 5 km in < 10 s flagged, `mocked` flag logged); never grants privilege.
- EDGE-03 Accuracy > 100 m / null island (0,0) / NaN / out-of-range lat/lng → dropped.
- EDGE-04 Airplane mode, tunnel, 2G, captive portal, DNS failure, TLS failure.
- EDGE-05 Duplicate/out-of-order/replayed batches → idempotent.
- EDGE-06 Device clock ±24 h, DST change, timezone change mid-trip.
- EDGE-07 App swiped away / OS kills task / Doze / OEM battery killers (Xiaomi, Oppo, Vivo, Samsung) → foreground service survival test; user guidance screen.
- EDGE-08 Permission revoked mid-trip (location, notifications, background) → graceful downgrade + prompt.
- EDGE-09 Battery saver / low power mode; battery 1%.
- EDGE-10 Low storage → SQLite write failure handled; cap queue.
- EDGE-11 Device reboot during active trip → resume prompt/auto-resume per policy.
- EDGE-12 Multiple devices same account → one active reporter per trip (last-wins with notice).
- EDGE-13 Crossing date line/poles, speed 0, very high altitude, antimeridian polylines.

**Trips and invites**
- EDGE-20 Join with expired/revoked/used-up/unknown/malformed code (SQLi/XSS strings, 10 000 chars, unicode, emoji) → identical generic error.
- EDGE-21 Two users use last slot simultaneously → exactly one succeeds.
- EDGE-22 Owner leaves/deletes account → ownership transfer or trip end with notice.
- EDGE-23 Ban then re-join attempt; kicked user's cached UI/queue sends → rejected.
- EDGE-24 Trip ended while members offline → their queued points rejected gracefully, UI explains.
- EDGE-25 Deep link while logged out / mid-OTP / on old app version / invalid scheme / malicious `convoy://` params (intent redirection tests).
- EDGE-26 Max members (50), max rally points per trip (50), max invites (10), long names, RTL names, emoji.

**Auth and session**
- EDGE-30 Token refresh failure on bad network; refresh while OTP pending.
- EDGE-31 Password manager / autofill; paste OTP with spaces/dashes.
- EDGE-32 Email with plus-addressing/uppercase/unicode/very long/disposable domains (policy).
- EDGE-33 User changes email while having trusted devices.
- EDGE-34 Account disabled/deleted while active session and queued SOS.

**Alerts and SOS**
- EDGE-40 SOS offline → retried; SOS cancel race with send; double-tap; accidental trigger protection; SOS spam rate-limit (3/hour) with override for genuine need escalation text.
- EDGE-41 Push token invalid → pruned; push delay; duplicate pushes dedupe by `alert_id`.
- EDGE-42 Falling-behind flapping at threshold → hysteresis + cooldown.

**Data**
- EDGE-50 Retention job during active read; partition missing → pre-created; purge idempotent.
- EDGE-51 Export with 100 k rows → streamed, size-capped, link expiry.
- EDGE-52 Locale/number formats, 24h/12h, units (km/mi) mixed.

**UI**
- EDGE-60 Font scale 200%, display size max, dark/light switch mid-screen, rotation, split-screen, foldables, RTL, keyboard overlap, notches, gesture nav vs 3-button.
- EDGE-61 Back-button behavior on every screen incl. OTP and SOS overlay.
- EDGE-62 Rapid navigation / double-tap submit → disabled-while-loading; idempotency.

## 7. Performance and load tests (PERF)
| ID | Scenario | Pass criteria |
|---|---|---|
| PERF-01 | Cold start mid-range Android | ≤ 2.5 s |
| PERF-02 | Map with 30/100 moving markers | ≥ 55 fps, no JS thread stalls > 100 ms |
| PERF-03 | Simulate 500 trips × 8 members (k6 + Realtime client) | Broadcast p95 < 1 s, error < 0.5% |
| PERF-04 | `location_latest` upsert 300/s | p95 < 50 ms; CPU < 70% |
| PERF-05 | OTP send burst 100/min | Within provider limits; queue; no data loss |
| PERF-06 | Soak 8 h active trip on device | No memory growth > 10%; battery ≤ target |
| PERF-07 | DB with 50 M breadcrumbs | Roster/replay queries < 300 ms |
| PERF-08 | Edge Function cold start | p95 < 800 ms |

## 8. Resilience / chaos tests (CHAOS)
Kill Realtime connection (fallback polling engages), DB restart (retries + queue), SMTP primary down (secondary used), Edge Function timeout (client idempotent retry), clock skew injection, packet loss 30%/latency 2 s, token-hook failure (fail **closed**: `twofa=false`), push provider 500s, storage unavailable.

## 9. Security testing (summary; full detail in 08)
SAST (Semgrep), SCA (OSV/npm audit/`license-checker`), secrets (gitleaks, trufflehog history scan), DAST (ZAP baseline + authenticated scan on Edge/PostgREST), mobile (MobSF static+dynamic, `apkleaks`, objection/Frida runtime checks), API fuzzing (Schemathesis/Restler on documented endpoints), RLS fuzz (random role/claims matrix), manual pentest per 08.

## 10. Mobile hardening checks (MASVS-aligned)
- Release build: `debuggable=false`, `allowBackup=false`, R8 minify on, Hermes bytecode, no sourcemaps in APK.
- No secrets or `service_role` in bundle (string/entropy scan of `index.android.bundle`).
- Cleartext traffic disabled (`network_security_config`), TLS ≥ 1.2, optional certificate pinning for API host (with pin-rotation plan).
- Tokens only in Keystore-backed storage; no tokens in logs/clipboard/screenshots.
- `FLAG_SECURE` on OTP/Login/Delete screens (block screenshots/recents preview).
- Exported components minimal; intent filters validated; deep-link params validated with Zod.
- Biometric app lock optional; screen-lock fallback.
- Root/jailbreak and emulator signals logged (not blocked) + Play Integrity attestation for sensitive endpoints (OTP send, account delete) in v1.1.
- Clipboard: OTP input doesn't read clipboard automatically.
- WebView: none in app (Legal viewer is native Markdown renderer).

## 11. Device and OS matrix
| Class | Examples | OS |
|---|---|---|
| Low-end | 2 GB RAM Android Go | 8–10 |
| Mid | Redmi/Realme/Samsung A-series | 11–14 |
| High | Pixel / Samsung S-series | 14–16 |
| OEM-killer set | Xiaomi (MIUI/HyperOS), Oppo/Vivo (ColorOS/Funtouch), OnePlus | latest |
| Tablet/foldable | Samsung Tab / Fold | latest |
| iOS (if enabled) | iPhone SE, iPhone 15 | last 2 majors |
Network conditions: Wi-Fi, 4G, 3G/2G throttled, offline, captive portal.

## 12. Privacy and compliance tests (PRIV)
| ID | Case |
|---|---|
| PRIV-01 | Background-location prominent disclosure shown **before** OS prompt, with accept/decline |
| PRIV-02 | Decline path works (foreground-only mode) |
| PRIV-03 | Ghost mode stops uploads ≤ 5 s; others see "Hidden" |
| PRIV-04 | Data export contains all user data, excludes other users' data |
| PRIV-05 | Deletion removes all rows (scripted DB scan by user id + email hash) and storage objects |
| PRIV-06 | Consent versions stored; re-consent triggered on version change |
| PRIV-07 | No location or email in analytics, logs, push bodies, Sentry breadcrumbs |
| PRIV-08 | Retention jobs honor user setting (0/7/30) |
| PRIV-09 | Play Data Safety form matches actual collection (checklist diff) |
| PRIV-10 | Legal docs reachable pre-login and from settings; links work offline (bundled) |

## 13. Accessibility and UX tests (A11Y)
Screen-reader pass S02→S13, focus order, labels, OTP field semantics, contrast script both themes, 200% text, reduce-motion, touch-target audit (≥ 48 dp), color-blind simulation on map markers, error announcements.

## 14. Security scorecard (feeds 10-ProductionReadiness)
Each control: **Pass = 1, Fail = 0**; any failed **Critical** control blocks release regardless of score. Target **100/100** (all controls pass).

| Domain | Controls | Weight |
|---|---|---|
| Authentication + 2FA (AUTH-01…28) | 28 | 20 |
| Authorization/RLS (RLS-01…12) | 12 | 20 |
| API/Edge Function security (08 §4) | 20 | 15 |
| Mobile hardening (§10) | 14 | 15 |
| Data protection + privacy (PRIV-01…10) | 10 | 10 |
| Supply chain + CI (§2) | 10 | 5 |
| Infra/config (08 §7) | 12 | 5 |
| Logging/monitoring/IR (08 §8) | 8 | 5 |
| Pentest findings (08 §9) | 0 open Critical/High | 5 |
Score = Σ(domain pass-rate × weight). **Release gate: 100 and zero open Critical/High; Medium allowed only with dated fix plan.**

## 15. Defect severity and SLA
| Severity | Definition | Fix SLA before release |
|---|---|---|
| Critical | Auth bypass, RLS bypass, data exposure, RCE | Block; fix immediately |
| High | Privilege escalation, OTP weakness, token leakage | Block; ≤ 3 days |
| Medium | Info leak minor, missing hardening | Plan ≤ 30 days |
| Low | Best practice | Backlog |

## 16. Test data and environments
Synthetic users only; staging has separate SMTP sink (Mailpit locally, test inbox in staging); GPX replays for realistic movement; seed scripts; no production data in lower environments.

## 17. Entry/exit criteria per phase
Entry: feature merged, unit tests written. Exit: all related cases above pass, no open S1/S2 defects, docs updated.

## 18. Reporting
Weekly test report (pass rate, flaky list, coverage, open defects); release report using template in 10.
