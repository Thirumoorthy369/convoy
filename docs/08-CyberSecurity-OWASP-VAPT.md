# 08 — Cybersecurity, OWASP Mapping & VAPT Plan: Convoy

Defensive security plan for **our own** system. All testing happens on staging/local with written authorization; never against production user data.

## 1. Security objectives
Confidentiality of location and identity data · Integrity of trip/alert data · Availability of SOS and live tracking · Accountability via audit · Privacy by design.

## 2. Assets and threat model

### 2.1 Assets
A1 location data (live + history) · A2 credentials/sessions/OTP · A3 profile and emergency contact · A4 invite codes · A5 push tokens · A6 service role key, SMTP creds, HMAC pepper · A7 audit log · A8 app binary/signing keys.

### 2.2 Adversaries
Stalker/abusive ex (high motivation, targeted) · opportunistic attacker · malicious trip member · curious insider/dev · credential stuffer · competitor/scraper · malware on device · network attacker (café Wi-Fi).

### 2.3 Trust boundaries
Device ↔ Internet ↔ Supabase (Auth/PostgREST/Realtime/Edge) ↔ SMTP/Push providers ↔ Postgres.

### 2.4 STRIDE summary
| Threat | Example | Control |
|---|---|---|
| **S**poofing | Fake user/session; fake GPS | Auth + 2FA; server plausibility; JWT signature |
| **T**ampering | Edit queue/payload; modified APK | RLS `with check`, Zod server-side, Play Integrity (v1.1), signature verification |
| **R**epudiation | "I never sent SOS" | `audit_log`, immutable inserts |
| **I**nfo disclosure | Read others' location; push lock-screen leak | RLS, private Realtime, no coords in push |
| **D**oS | OTP/email bombing; join-code guessing; realtime flood | Rate limits, CAPTCHA, message size caps, connection limits |
| **E**levation | Member → leader; skip 2FA | RLS role checks, `twofa` claim, no client-writable role columns |

### 2.5 Abuse-specific threats (stalking)
Covert tracking of a person without consent is the top product risk: members always see a persistent "sharing" indicator (foreground notification), sharing only during active trips, easy leave/ghost mode, trip end stops sharing, no "silent add" (user must accept/join), no location history visible to others except leaders per disclosed policy, in-app report/block, Terms prohibit non-consensual tracking.

## 3. OWASP Mobile Top 10 (2024) mapping
| # | Risk | Convoy control | Test |
|---|---|---|---|
| M1 | Improper Credential Usage | No hardcoded keys; anon key only; secrets server-side; SecureStore | Bundle scan, MobSF |
| M2 | Inadequate Supply Chain Security | Lockfile, pinned deps, OSV/Dependabot, EAS reproducible builds, provenance | CI SCA |
| M3 | Insecure Authentication/Authorization | Password + email OTP, RLS, short JWT, refresh rotation | AUTH/RLS suites |
| M4 | Insufficient Input/Output Validation | Zod client + server, DB check constraints, output encoding in emails | Fuzzing, edge cases |
| M5 | Insecure Communication | TLS only, no cleartext, optional pinning | MITM test with Burp, `network_security_config` |
| M6 | Inadequate Privacy Controls | Minimization, consent, ghost mode, retention, deletion | PRIV suite |
| M7 | Insufficient Binary Protections | R8, Hermes bytecode, debuggable off, tamper signals | Static/dynamic analysis |
| M8 | Security Misconfiguration | Manifest review, exported components, backups off, CORS/headers on functions | Manifest audit, config scan |
| M9 | Insecure Data Storage | Keystore, no sensitive logs, `FLAG_SECURE`, SQLite holds only trip points (no tokens) | Device forensics test (adb pull, run-as on debug build) |
| M10 | Insufficient Cryptography | CSPRNG OTP, HMAC-SHA256, constant-time compare, AES-GCM for session blob key in Keystore | Code review |

## 4. API security (OWASP API Top 10 2023) and Edge Function controls
| API risk | Control |
|---|---|
| API1 BOLA | RLS on every table; functions re-check membership; UUIDs not secrets |
| API2 Broken auth | Verify JWT in every function; `twofa` required except OTP endpoints; token hook fails closed |
| API3 Property-level authz | Views expose safe columns; update policies restrict columns via RPC |
| API4 Unrestricted resource consumption | Rate limits per account/IP, payload size caps (≤ 32 KB), batch cap (≤ 20 points), pagination caps, Realtime message rate caps |
| API5 Function-level authz | Leader-only RPCs check `is_leader()` |
| API6 Sensitive business flows | OTP send, join, SOS, delete have dedicated limits + CAPTCHA/attestation |
| API7 SSRF | No user-supplied URLs fetched server-side; allowlisted outbound hosts only |
| API8 Misconfiguration | Strict CORS (none needed for mobile), security headers, no verbose errors, debug off |
| API9 Improper inventory | Single documented endpoint list (02 §4); old versions removed |
| API10 Unsafe consumption | Validate SMTP/push provider responses; never trust webhook payloads without secret/HMAC |

Edge Function checklist (all 20 count in scorecard): JWT verify · input schema · method allowlist · constant-time compares · generic errors · no secrets in logs · rate limit · idempotency keys · timeouts · least-privilege DB access (service role only inside function, never returned) · parameterized queries · SMTP creds from secrets · HMAC pepper from secrets · webhook auth · size limits · replay protection (nonce/challenge id) · audit events · error alerting · no open redirects · dependency pinning (`deno.lock`).

## 5. OWASP ASVS / MASVS control focus (L2 selection)
V2 Authentication (password policy, breach check, MFA, recovery) · V3 Session · V4 Access control · V5 Validation · V6 Cryptography · V7 Logging · V8 Data protection · V9 Communications · V10 Malicious code/supply chain · V11 Business logic · V13 API · MASVS-STORAGE, CRYPTO, AUTH, NETWORK, PLATFORM, CODE, RESILIENCE, PRIVACY.

## 6. Email OTP — specific security analysis
| Risk | Mitigation |
|---|---|
| Code guessing | 10⁶ space, 5 attempts, lock, per-account throttling |
| Interception (email compromise) | Not fully preventable → trusted-device limits, fresh OTP for sensitive ops, login notifications, optional TOTP (F-34) |
| Code in logs/DB | Only HMAC stored; never logged; email body only |
| Phishing ("send me your code") | Email text warns "Convoy staff never ask for this code" |
| OTP bombing/harassment | Per-account/IP limits, cooldown, CAPTCHA, hide existence |
| Replay | Single-use, bound to `user_id` + purpose + challenge id |
| SMTP header injection | Strict address validation; templates with encoded fields; no user content in headers |
| Deliverability failures → lockout | Secondary provider, SPF/DKIM/DMARC alignment, monitoring of bounces |
| Downgrade (skip OTP) | `twofa` claim required by RLS; hook fails closed; tests AUTH-04/19 |

## 7. Infrastructure and configuration hardening (12 controls)
1. Separate Supabase projects per env; prod access via SSO + MFA, least privilege.
2. `service_role`, SMTP, pepper stored only as Supabase secrets; rotated every 90 days or on incident.
3. Network restrictions/IP allowlist for DB direct connections; pooler only for app.
4. Leaked-password protection and minimum password length enabled in Auth.
5. Email rate limits and CAPTCHA enabled in Auth settings.
6. Redirect URL allowlist for Auth (deep links only).
7. Storage buckets private by default; signed URLs short-lived.
8. Daily backups + PITR (paid) + restore drill quarterly.
9. DNS: SPF, DKIM, DMARC (p=quarantine → reject), MTA-STS, TLS-RPT for sender domain.
10. `/.well-known/security.txt`, `assetlinks.json` served over HTTPS with correct fingerprint.
11. GitHub: branch protection, required reviews, signed commits for releases, secret scanning, Dependabot, 2FA for all contributors.
12. Signing keys: upload key offline backup; Play App Signing enabled; EAS credentials access limited.

## 8. Logging, monitoring and incident response (8 controls)
1. `audit_log` events: login failure, OTP send/verify/lock, role change, invite create/revoke, SOS, deletion, export.
2. Alert rules: > 20 login failures/5 min, OTP lock spikes, new admin, function error spikes.
3. No PII/coordinates in logs; emails hashed.
4. Log retention 90 days operational / 1 year audit.
5. Incident runbook (11 §10): detect → triage → contain (revoke sessions, rotate secrets, disable function) → eradicate → recover → notify (users/regulator within legal timelines) → postmortem.
6. Severity matrix and on-call contact.
7. Breach notification template ready.
8. Tabletop exercise before launch and yearly.

## 9. VAPT plan

### 9.1 Scope
In: Android app (release APK/AAB, staging backend), Supabase staging project (Auth, PostgREST, Realtime, Edge Functions, Storage), SMTP email flows, deep links, landing/legal pages if hosted.
Out: Supabase/Expo/Google infrastructure itself, social engineering of third parties, DoS beyond agreed load, production data.

### 9.2 Rules of engagement
Written authorization; staging only; test accounts; time windows; no real user data; report immediately on Critical; retest after fix.

### 9.3 Methodology
OWASP MASTG (mobile), OWASP WSTG (web/API), PTES phases: recon → threat modeling → vulnerability analysis → exploitation (safe) → post-exploitation (impact only) → reporting → retest.

### 9.4 Tooling (own system)
Burp Suite/ZAP (proxy + API), MobSF (static/dynamic), jadx/apktool (decompile review), Frida/objection (runtime checks, SSL pinning/root detection behavior), adb (data-at-rest inspection), Semgrep, gitleaks/trufflehog, nuclei (config checks), Schemathesis (API fuzz), k6 (rate-limit verification), pgTAP (RLS), `jwt_tool` (JWT claim tampering), Mailpit (email capture).

### 9.5 Test case list (VAPT-xx) — all must pass
| ID | Area | Test | Pass condition |
|---|---|---|---|
| VAPT-01 | Auth | Skip OTP by calling PostgREST with AAL1 JWT | 0 rows / denied |
| VAPT-02 | Auth | Modify JWT claims (`twofa`, `role`, `sub`) | 401 |
| VAPT-03 | Auth | Replay old OTP / other user's challenge id | Denied |
| VAPT-04 | Auth | Brute force OTP with parallel requests (race on attempts) | Locked ≤ 5 total (atomic counter) |
| VAPT-05 | Auth | Account enumeration via login/reset/signup/OTP timing and messages | No differences |
| VAPT-06 | Auth | Password reset poisoning/host header | No impact |
| VAPT-07 | Session | Refresh-token theft/reuse | Family revoked |
| VAPT-08 | AuthZ | IDOR/BOLA across trips with all UUIDs | Denied |
| VAPT-09 | AuthZ | Mass assignment (set `role`, `owner_id`, `state`, `ghost_mode` of others) | Denied |
| VAPT-10 | AuthZ | Realtime: subscribe/publish to other trip topics, wildcards | Denied |
| VAPT-11 | AuthZ | Removed member keeps receiving updates | Stops within 5 s |
| VAPT-12 | Input | SQLi/NoSQLi/RPC param injection, PostgREST operator abuse | No effect |
| VAPT-13 | Input | Oversized payloads, nested JSON, malformed geo | Rejected with 4xx |
| VAPT-14 | Input | XSS/HTML/header injection in names, labels, emails | Encoded/rejected |
| VAPT-15 | Business logic | Invite code brute force, join race, reuse after revoke | Limited/denied |
| VAPT-16 | Business logic | Fake SOS spam, SOS on ended trip, SOS as non-member | Limited/denied |
| VAPT-17 | Business logic | Spoof location speed/jumps to trigger/avoid alerts | Flagged, no privilege |
| VAPT-18 | DoS | OTP email bombing across many accounts/IPs | Limited globally (budget cap) |
| VAPT-19 | DoS | Realtime connection/message flood | Throttled |
| VAPT-20 | Crypto | OTP randomness test, hash storage review, constant-time compare | Pass |
| VAPT-21 | Network | MITM with user-installed CA | Pinned host refuses (if pinning on) / TLS enforced |
| VAPT-22 | Network | Cleartext fallback attempts | Blocked |
| VAPT-23 | Storage | adb backup / run-as / rooted device file inspection | No tokens/PII in plaintext |
| VAPT-24 | Binary | Decompile; search secrets/keys/endpoints | No secrets; only anon key/URL |
| VAPT-25 | Binary | Repackage/tamper APK | Play signature mismatch; integrity signal logged |
| VAPT-26 | Platform | Exported activities/receivers/providers abuse, intent redirection, deep link param injection | No privilege/sensitive data |
| VAPT-27 | Platform | Screenshot/recents/overlay (tapjacking) on OTP/SOS | `FLAG_SECURE`, filterTouches |
| VAPT-28 | Privacy | Push payload and logs contain no coordinates/emails | Pass |
| VAPT-29 | Storage service | Access other users' avatars/exports, path traversal | Denied |
| VAPT-30 | Config | Verbose errors, debug endpoints, CORS, headers, directory listing | None |
| VAPT-31 | Supply chain | Dependency confusion/typosquat review, install scripts audit | Clean |
| VAPT-32 | Email | SPF/DKIM/DMARC spoofing of our domain; header injection | Rejected |
| VAPT-33 | Deletion | Data remains after deletion (DB, storage, logs, backups policy) | Gone within SLA |
| VAPT-34 | Abuse | Covert tracking attempt (add user without consent, hidden sharing) | Impossible by design |

### 9.6 Severity and remediation
CVSS v4/v3.1 + business context. Critical/High fixed and retested before release; Medium ≤ 30 days; Low backlog. Each finding: ID, description, steps, evidence, impact, fix, retest result.

### 9.7 Report template
Executive summary · scope · methodology · findings table · detailed findings · positive observations · residual risk register · retest results · sign-off.

### 9.8 Cadence
Pre-launch full VAPT; automated DAST/SAST every release; manual re-test after major auth/realtime changes; yearly external pentest (recommended once users grow); responsible disclosure policy with `security@` mailbox and 90-day coordinated disclosure.

## 10. Secure development rules (developer checklist)
No secrets in code; validate all input with Zod; never trust client roles; every new table gets RLS + tests; SECURITY DEFINER functions set `search_path`; no `select *` exposure of sensitive tables; dependency changes reviewed; threat model updated on new features; security review required for auth/RLS/Edge changes (CODEOWNERS).

## 11. Residual risks (documented and accepted)
| Risk | Why remains | Compensating control |
|---|---|---|
| Email account takeover defeats email OTP | Email is inherently weaker | Trusted-device limits, sensitive-action re-OTP, optional TOTP, login alerts |
| Rooted/malware device can read memory | OS-level limits | Short tokens, minimal data on device |
| Plan-dependent Supabase limits | Vendor | Load tests, upgrade path, abstraction |
| Location sensitivity | Core purpose | Minimization, consent, retention, ghost mode |
