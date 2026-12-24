# 01 — Product Requirements Document (PRD): Convoy

Version 1.0 · Owner: project maintainer · Status: Draft for build

## 1. Purpose
Define what Convoy does, for whom, and how we know it works. Technical detail lives in 02-TRD; flows in 03-AppFlow; visuals in 04-UIDesign.

## 2. Personas
| Persona | Description | Needs | Pain today |
|---|---|---|---|
| **Ravi — Ride Captain** | Leads a 15-rider bike club | See everyone, regroup fast, alert on stragglers | WhatsApp pin sharing is manual and stale |
| **Meena — Family Driver** | 2-car family road trip | Know the other car is OK, share ETA | Calls while driving |
| **Arjun — Trek Participant** | Weekend trek, low battery | Low battery drain, SOS | No signal, no visibility |
| **Sana — Cautious Member** | Joins friends' trips | Control who sees her location and when | Fear of being tracked permanently |

## 3. Goals / Non-goals
**Goals:** reliable live group location; fast safety signals; minimal friction to join; privacy by default; secure authentication.
**Non-goals (MVP):** turn-by-turn navigation, social network features, ads, AI features, replacing emergency services.

## 4. Feature list (MoSCoW)

### Must (MVP)
| ID | Feature | Summary |
|---|---|---|
| F-01 | Public landing dashboard | Pre-login home: hero, features, interactive demo map with simulated convoy, privacy/terms links, theme toggle, Sign up / Log in CTAs |
| F-02 | Sign up | Email + password, strong-password rules, consent to Terms and Privacy (versioned), email verification via OTP |
| F-03 | Login + Two-factor | Password then 6-digit email OTP (SMTP). Trusted-device option (30 days) |
| F-04 | Forgot / reset password | OTP-verified reset, all sessions revoked on reset |
| F-05 | Profile | Display name, avatar, vehicle label, emergency contact (optional) |
| F-06 | Create trip | Name, destination pin, optional start time, visibility settings |
| F-07 | Invite & join | 8-char code + deep link `convoy://join/<code>` + HTTPS link; expiry, max uses, revoke |
| F-08 | Roles | Owner, co-leader, member; owner transfers; kick/ban |
| F-09 | Live map | Member markers, speed, heading, battery, last-seen; follow-me / fit-all; light/dark map style |
| F-10 | Rally points | Drop pin with label/type (fuel, food, meet, hazard); notify members; mark "arrived" |
| F-11 | Quick status | OK / Stopping / Need help / Low fuel presets; visible on roster |
| F-12 | Falling-behind alert | Server-computed when a member is > threshold from group/leader for > T seconds |
| F-13 | Signal-lost alert | No update for > T seconds → "last seen" badge + optional alert |
| F-14 | SOS | One-tap (hold 2 s) sends location + push to all members; cancellable; audit-logged |
| F-15 | Offline queue | Local buffering, ordered, idempotent sync on reconnect |
| F-16 | Push notifications | Rally, alerts, SOS, join/leave; per-type preferences; Android channels |
| F-17 | Trip history & replay | Route polyline, distance, duration, stops; replay slider |
| F-18 | Theme | Light, Dark, System; persisted; map style follows |
| F-19 | Legal screens | In-app Privacy Policy and Terms (versioned, re-consent on change) |
| F-20 | Privacy controls | Ghost mode (pause sharing), precision (exact/approx), per-trip sharing, auto-stop on trip end |
| F-21 | Account deletion + data export | In-app, 2FA-confirmed, full erase within 30 days (immediate soft-disable) |
| F-22 | Session & device management | List devices, sign out others, trusted devices revoke |

### Should (v1.1)
| ID | Feature |
|---|---|
| F-30 | Trip text chat (short messages, rate-limited, report/mute) |
| F-31 | Read-only "Follow link" for family (expiring token, no account) |
| F-32 | Speed-limit alert (user-defined) |
| F-33 | Trip summary card (shareable image, no live data) |
| F-34 | Authenticator-app TOTP as additional 2FA option |
| F-35 | Battery-saver auto mode (adaptive sampling by battery/motion) |
| F-36 | Multi-language (English, Tamil, Hindi) |

### Could (later)
Planned route import (GPX), ETA to next rally point, trip templates, Wear OS glance, home-screen widget, web viewer.

### Won't (now)
Voice chat, payments/subscriptions, AI features, public discovery of trips.

## 5. User stories and acceptance criteria (excerpt — full IDs map to test cases in 07)

**US-01 (F-03)** As a returning user I log in with email + password and confirm a 6-digit code emailed to me.
- Given valid credentials, when I submit, then a code is emailed within 30 s and I'm taken to the OTP screen.
- Code valid 10 min, max 5 attempts, resend after 60 s (max 5 sends/hour), single-use.
- Wrong code shows a generic error and attempt count; after 5 failures the challenge is locked and I must restart login.
- Until OTP succeeds, no protected data is accessible (verified by RLS tests).

**US-02 (F-07)** As a captain I share a link; friends join in two taps.
- Link opens app (or store page if not installed); unauthenticated users are routed through sign-up then land in the trip.
- Expired/revoked/full invites show a clear error with no information leak about the trip.

**US-03 (F-14)** As a member I can send SOS if in danger.
- Hold 2 s to trigger; 5 s undo window; all active members get high-priority push within 5 s (online).
- SOS shows sender, last position, battery, time; each recipient can mark "Acknowledged".
- App states clearly that SOS alerts the group only, not emergency services.

**US-04 (F-20)** As a cautious member I can pause sharing instantly.
- Ghost mode stops location uploads within 5 s and shows "Hidden" to others (not last known position).

**US-05 (F-15)** As a rider in a tunnel my track still syncs afterwards.
- Points stored locally with sequence IDs; on reconnect uploaded in order; duplicates ignored server-side.

**US-06 (F-21)** As a user I can delete my account.
- Requires password + OTP; shows what will be erased; sessions revoked immediately; data purged ≤ 30 days; confirmation email sent.

**US-07 (F-18)** As a user I choose Light, Dark, or System theme; the choice persists and applies to all screens, including the map.

**US-08 (F-01)** As a visitor I see what the app does before creating an account.
- Landing loads < 2 s on mid-range device; demo map works with zero permissions; links to Privacy and Terms visible.

## 6. Non-functional requirements (summary)
| Area | Requirement |
|---|---|
| Performance | Cold start ≤ 2.5 s mid-range Android; map 60 fps with 30 markers; location→screen p95 ≤ 3 s |
| Reliability | Crash-free ≥ 99.5%; no data loss for queued points ≤ 24 h offline |
| Battery | ≤ 5%/hour extra drain in active-trip background mode (target, mid-range device) |
| Security | See 07 and 08; zero Critical/High open at release |
| Privacy | Data minimization, explicit consent, deletion, export |
| Accessibility | WCAG 2.2 AA-aligned: contrast ≥ 4.5:1, touch targets ≥ 48 dp, TalkBack labels |
| Compatibility | Android 8+ (API 26+); latest two iOS versions when iOS enabled |
| Localization | English at launch, string externalized for more |
| Availability | Target 99.5% (managed services) |

## 7. Authentication requirements (detail)
- Passwords ≥ 12 chars, checked against breached-password list (Supabase leaked-password protection or HIBP k-anonymity); no composition gimmicks beyond length + not common.
- Mandatory email OTP second factor on every new device/login; "Trust this device 30 days" optional, revocable.
- Email OTP also required for: signup verification, password reset, email change, account deletion, adding trusted device.
- Lockout: 10 failed logins/15 min per account+IP → temporary block with exponential back-off; CAPTCHA after 3 failures.
- Generic error messages (no account enumeration). Timing-equalized responses.
- Sessions: access token 15 min, refresh rotation with reuse detection, absolute session lifetime 30 days, idle 14 days.

## 8. Legal and compliance requirements
- Privacy Policy and Terms (drafts in 12, 13) shown before sign-up, linked from landing, settings, store listing; acceptance versioned and timestamped.
- Google Play: Data Safety form, background-location declaration with prominent in-app disclosure, in-app account deletion + web deletion URL.
- GDPR/DPDP-style rights: access, export, rectification, erasure, withdrawal of consent, grievance contact.
- Minimum age 18 (MVP) — no child-directed features.
- Safety disclaimers: do not operate the phone while driving; SOS is not an emergency service.

## 9. Analytics (privacy-respecting)
Aggregate, non-location events only (screen views, feature use, funnel steps, errors) with opt-out; no advertising IDs; no third-party trackers in MVP. Crash reporting (Sentry) with PII scrubbing.

## 10. Release plan
Internal → closed beta (≥ 12 testers as Play requires for new personal accounts — verify current rule) → staged production rollout 10% → 50% → 100% with go/no-go gates in 10.

## 11. Open questions
1. Free forever vs paid tiers later? (affects limits; no payments in MVP)
2. iOS at launch or after Android stabilizes? (default: after)
3. Region-specific data residency (choose Supabase region closest to users, e.g., Mumbai/Singapore).

## 12. Traceability
Every F-ID maps to: screen(s) in 04, flow in 03, tables in 06, tests in 07, security controls in 08, implementation step in 09.
