# 00 — Project Brief: Convoy

> Live group-ride and road-trip companion. React Native (Expo) + Supabase. No AI features.
> Doc set: 00 Brief · 01 PRD · 02 TRD · 03 AppFlow · 04 UI · 05 System · 06 Schema · 07 Security-Testing · 08 OWASP/VAPT · 09 Implementation · 10 Readiness · 11 Workflow · 12 Privacy · 13 Terms

| Field | Value |
|---|---|
| Product | Convoy |
| Type | Cross-platform mobile app (Android first, iOS-ready) |
| Stack | Expo (React Native, TypeScript), Expo Router, Supabase (Auth, Postgres + PostGIS, Realtime, Edge Functions, Storage) |
| Owner | Project maintainer |
| Status | Planning |
| Version of docs | 1.0 |

## 1. One-line pitch
Create a trip, invite friends with a link, and see everyone move on a live map — with rally points, falling-behind alerts, one-tap SOS, and offline-tolerant sync.

## 2. Problem
Groups on bikes, cars and treks lose each other: someone misses a turn, loses signal, or stops for fuel and nobody knows. Messaging apps share one-off pins, not live position; navigation apps don't understand "a group".

## 3. Target users
1. **Bike clubs / riders** (primary): 4–30 riders, long highways, patchy signal.
2. **Family/friends road trips**: 2–6 cars.
3. **Trekking / event groups**: slow-moving, battery-sensitive.

## 4. Solution summary
- Trips with roles (owner, co-leader, member) and a lifecycle (planned → active → ended → archived).
- Live map with member positions, speed, battery, "last seen".
- Rally points, quick status ("Stopping", "Need help"), SOS to the group.
- Falling-behind and signal-lost alerts computed server-side.
- Offline queue so data syncs when signal returns; route replay after the trip.
- Public landing dashboard (before login), email-OTP two-factor authentication, light/dark theme, in-app Privacy Policy and Terms, account deletion and data export.

## 5. Backend decision (short answer)
**Supabase alone is enough for MVP and the first several thousand users.** No custom server is needed: Auth, Postgres/PostGIS, Realtime (Broadcast + Presence), Storage, and Edge Functions (Deno) cover everything including SMTP email OTP. A separate backend becomes worthwhile only on triggers listed in 05-SystemDesign §9 (e.g., sustained realtime load beyond plan limits, heavy batch processing, non-HTTP protocols).

## 6. Scope
**In (MVP):** auth + 2FA, trips, invites, live map, rally points, alerts, SOS, offline queue, history, notifications, themes, legal screens, privacy controls, account deletion.
**Out (MVP):** in-app navigation/turn-by-turn, voice chat, payments, AI features, web admin console, public social feed.

## 7. Success metrics (first 90 days after launch)
| Metric | Target |
|---|---|
| Trips started per week | ≥ 50 |
| Median members per active trip | ≥ 4 |
| Crash-free sessions | ≥ 99.5% |
| Location update delivery latency p95 | ≤ 3 s (when online) |
| 2FA completion rate (login) | ≥ 95% |
| Store rating | ≥ 4.3 |
| Open Critical/High security findings at launch | 0 |

## 8. Key constraints and risks
| Risk | Mitigation |
|---|---|
| Background location is policy-sensitive (Play review, battery, OS kill) | Foreground service, clear in-app disclosure, adaptive sampling, Play declaration + demo video prepared early |
| Location is highly sensitive personal data | Minimal retention, RLS everywhere, ghost mode, encryption in transit/at rest, deletion on request |
| Email OTP deliverability | Dedicated SMTP provider, SPF/DKIM/DMARC, resend cooldown, fallback copy |
| Supabase free-tier limits | Throttled writes, Broadcast for ephemeral data, upgrade path documented |
| "100/100 security" expectation | Defined scorecard in 10-ProductionReadiness; zero open Critical/High; honest residual-risk register |

## 9. Timeline (indicative, solo dev)
| Phase | Weeks | Outcome |
|---|---|---|
| 0 Setup + design | 1 | Repo, CI, Supabase projects, design tokens |
| 1 Auth + 2FA + legal + theme + landing | 2 | Secure entry flow |
| 2 Trips + invites + map | 2 | Foreground live tracking |
| 3 Realtime + rally + alerts + SOS | 2 | Core value |
| 4 Background location + offline | 2 | Real-world reliability |
| 5 Hardening: tests, VAPT, perf | 2 | Release candidate |
| 6 Store submission + closed testing | 2+ | Production |

## 10. Definition of success
Ship to Google Play production with all gates in 10-ProductionReadiness passed, zero open Critical/High findings, and a rehearsed rollback plan.
