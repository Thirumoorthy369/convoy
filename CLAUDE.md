# CLAUDE.md — Convoy (Expo React Native + Supabase)

**Read `PROGRESS.md` first every session.** It is the single source of loop state (backlog, cycle log, findings). Then `git status` and `git log -5`.

Source of truth for requirements: `docs/00-BRIEF.md` … `docs/13-TermsAndConditions.md`. Re-read the relevant section before each task. If a doc conflicts with current official docs, follow the official docs and record it in `DECISIONS.md`.

## Stack
Expo (pinned SDK) + Expo Router + TypeScript `strict` · Zustand · TanStack Query · React Hook Form + Zod · MapLibre (decision gate, 02 §11) · expo-location/task-manager · expo-sqlite (offline queue) · expo-secure-store · expo-notifications · Supabase only (Auth, Postgres+PostGIS+RLS, Realtime Broadcast/Presence, Storage, Edge Functions on Deno, pg_cron, pg_net) · SMTP email-OTP 2FA via Edge Functions + custom access token hook · Sentry · Jest + RNTL + MSW, pgTAP, Deno test, Maestro, k6.
**No AI features anywhere in the app.**

## Folder layout (docs/09-Implementation.md §2; repo root is the project root)
```
app/                  Expo Router routes ((public) (auth) (app) _layout guards)
src/theme|lib|features|components|i18n
assets/legal/         bundled privacy.md / terms.md (from docs 12, 13)
supabase/             migrations/ functions/{otp-send,otp-verify,trip-join,notify,account-delete,data-export,health,_shared}/ tests/ config.toml seed.sql
.github/workflows/    CI
docs/                 the 14 spec files
scripts/              contrast, secret scan, bundle scan, i18n key check
load/  .maestro/      k6 and Maestro
PROGRESS.md DECISIONS.md SECURITY-SCORECARD.md ENV-SETUP.md
```

## Commands (cmd-compatible; npm scripts are cross-platform)
```
npm run verify          # ONE gate: typecheck + lint + format:check + lint:selftest + pin:check + scan:secrets + jest --coverage
npm run typecheck | lint | format | contrast | pin | pin:check | scan:secrets | check:env
npm test -- --coverage
npx supabase start | stop | status | db reset   # needs Docker Desktop running
npx supabase test db                            # pgTAP
npm run test:integration                        # real HTTP against the local stack (start it first)
node scripts/setup-local-functions-env.cjs      # once: local-only secrets for Edge Functions (before supabase start)
deno test (supabase/functions)                  # Edge Function tests (or npm run test:functions)
npx expo start --dev-client                     # run app (dev build, not Expo Go)
npm run audit:gate                              # fails on High/Critical; allowlist is empty (D-021)
npm run setup:app-env [-- --lan]               # .env for the local stack (public key only)
npm run web                                     # web preview of the app (development only)
npm run gen:legal                               # after editing docs/12 or docs/13
```
**Always judge gates by exit code** (`npm run verify` then `$?`/`&&`), never through a pipe to tail/grep. Commit only via `npm run verify && git commit`.
Tooling notes: use `npx expo install <pkg>` then `npm run pin` (exact versions). Do not write regex/backslash-heavy files via shell heredocs or sed (backslashes get halved) — use the Write/Edit tools. Tests live in `__tests__/` (never inside `app/`, it is the route tree). npm 12 blocks dependency install scripts; approve one only when a task needs it.

## Rules (non-negotiable)
- Never put secrets in the repo, chat or logs. Never use/reference a Supabase `service_role` key in the app. `.env.example` has empty values; real values live in git-ignored `.env`, Supabase secrets, EAS secrets, GitHub secrets.
- Pin exact dependency versions; verify package names/versions against current official docs before installing.
- Every new table: RLS enabled (+ `force`) + pgTAP tests (anon, AAL1/no `twofa`, non-member, member, leader, removed member, cross-trip). Every policy requires `public.is_2fa_ok()`.
- Validate every external input with Zod (client) and server-side (Edge/DB constraints). No PII, coordinates, tokens or OTP codes in logs. Generic auth errors, no enumeration.
- Design tokens only — no hardcoded colors. Both themes, accessibility labels, loading/empty/error states on every screen.
- Tests first; never edit a test to make it pass (explain in the cycle log if a test is wrong). Never mark DONE without green verification evidence in `PROGRESS.md`.
- Conventional Commits (`feat: fix: sec: test: docs: chore:`), small commits. **Never push.** No destructive commands (`rm -rf`, `git reset --hard`, force-push, dropping DBs) without asking.
- Things only the human can provide (Supabase URL/keys, SMTP, Turnstile, Sentry, Play Console, real devices) → mark `BLOCKED-HUMAN` in `PROGRESS.md` with exact steps (see `ENV-SETUP.md`); move on.
- Report what cannot be verified (real-device battery, OEM kills, Play review, load at scale, SMTP deliverability) as `BLOCKED-HUMAN` with a manual script — never as passed.
- Legal docs stay drafts with placeholders; remind the user they need lawyer review.

## The loop (per cycle)
A Orient → B Plan (5–10 lines in cycle log) → C Test first → D Implement minimum → E Verify (typecheck, lint, test --coverage, supabase db reset, supabase test db, + Deno/secret scan/audit as applicable) → F Hostile self-review (2FA/RLS, input validation, enumeration, doc-exactness, EDGE cases, DECISIONS) → G Record + commit → H ≤8-line cycle report.
Phase order P0→P6; do not start a phase until the previous exit check passes. Stop conditions: see the loop prompt (Critical/High finding, undecidable irreversible choice, repeated unrelated failures, destructive/spend/real-credential action, only BLOCKED-HUMAN left).
