# 11 — Engineering Workflow: Convoy

## 1. Branching and commits
- Trunk-based with short-lived branches: `feat/<id>-slug`, `fix/<id>-slug`, `chore/...`, `release/x.y.z`, `hotfix/...`.
- Conventional Commits (`feat:`, `fix:`, `sec:`, `docs:`, `test:`, `chore:`); squash-merge; signed tags for releases.
- `main` always releasable; protected: required PR review (1 + CODEOWNER for `supabase/`, auth, RLS), required checks, no force-push, linear history.

## 2. Environments and promotion
| Env | Trigger | Backend | Distribution |
|---|---|---|---|
| local | developer | Supabase CLI (Docker), Mailpit | dev build / emulator |
| staging | merge to `main` | Supabase staging | EAS `preview` APK, internal testers |
| production | tag `vX.Y.Z` + manual approval | Supabase prod | Play internal → closed → production |

## 3. Daily developer loop (Windows CMD)
```bat
git checkout -b feat/F-10-rally
npx supabase start               :: local backend
npx supabase db reset            :: apply migrations + seed
npx expo start --dev-client      :: run app (dev build installed)
npm run typecheck && npm run lint && npm test
npx supabase test db             :: pgTAP
git commit -m "feat(rally): add rally point creation"
git push -u origin HEAD          :: open PR
```

## 4. Pull request checklist (template)
- [ ] Linked issue / F-ID
- [ ] Tests added (unit/component/DB/E2E as relevant)
- [ ] RLS policy + pgTAP for any schema change
- [ ] Security impact reviewed (auth, input, logging, new dependency)
- [ ] Both themes + TalkBack label checked (UI changes)
- [ ] No secrets, no PII in logs
- [ ] Docs updated (doc IDs)
- [ ] Migration is forward-only and reversible by a new migration
- [ ] Screenshots/video attached

## 5. CI pipeline (GitHub Actions)
```
on: pull_request, push(main)
jobs:
  verify:   install (npm ci) → typecheck → lint → unit/component → coverage gate
  security: gitleaks → semgrep → osv-scanner/npm audit → license check
  db:       supabase start → db reset → migration lint → pgTAP
  functions: deno fmt/lint/test (+ deno.lock check)
  build:    eas build --profile preview (on main) → MobSF static scan
  e2e:      Android emulator + Maestro smoke (on main, nightly full)
  perf:     k6 against staging (nightly)
```
Required to merge: `verify`, `security`, `db`, `functions`. Required to release: all plus `e2e` and readiness report (10).

## 6. Database migration workflow
1. `npx supabase migration new add_rally_arrivals` → edit SQL.
2. Write pgTAP tests (positive/negative RLS).
3. `npx supabase db reset` locally; run tests.
4. PR → CI applies to clean DB and to a staging snapshot.
5. Merge → auto-apply to staging; prod applied on release by approved workflow (`supabase db push`), preceded by backup.
6. Never edit applied migrations; fix forward. Destructive changes use expand → migrate → contract across two releases.

## 7. Edge Function workflow
Develop with `npx supabase functions serve`; unit tests with Deno; secrets via `npx supabase secrets set`; deploy via CI (`supabase functions deploy`); verify `health` and OTP smoke test post-deploy; pin dependencies with `deno.lock`.

## 8. Release workflow
1. Cut `release/x.y.z`; freeze scope; bump version.
2. Run full CI + nightly suites + VAPT delta + readiness checklist (10).
3. `eas build -p android --profile production` → upload mapping/source maps.
4. Submit to Play internal → closed → staged production (10% → 50% → 100%) with 24 h bake each.
5. Monitor per 10 §7; halt/rollback criteria defined.
6. Tag, changelog, update docs, announce.

**Rollback:** halt staged rollout; promote previous AAB; disable features via `app_config` flags; forward-fix DB; revoke compromised secrets if relevant. OTA (EAS Update) only for JS-safe fixes on a staged channel with instant rollback.

## 9. Secrets and access management
- Secrets only in Supabase secrets, EAS secrets, GitHub encrypted secrets; never in repo or chat.
- Rotation: SMTP/pepper/webhook secrets every 90 days or on incident; rotating `OTP_PEPPER` invalidates in-flight OTPs (acceptable, 10 min TTL) — schedule off-peak.
- Access: least privilege, SSO + 2FA, quarterly access review, offboarding checklist.
- Signing keys: upload keystore stored offline (two encrypted copies); EAS credential access limited.

## 10. Incident response
| Sev | Examples | Response |
|---|---|---|
| SEV1 | Data exposure, auth bypass, SOS outage | Page immediately; contain (disable function/flag, revoke sessions, rotate secrets); legal/regulatory assessment; user notice per law |
| SEV2 | OTP emails failing, Realtime down, high error rate | Fix/failover within 4 h; status banner |
| SEV3 | Minor bug, degraded perf | Next release |
Steps: detect → triage → contain → eradicate → recover → communicate → blameless postmortem (within 5 days) → action items tracked. Keep a timeline log and evidence.

Runbooks (one page each): SMTP outage (switch provider), Realtime degradation (polling fallback), DB overload, leaked secret, abuse/harassment report, account takeover report, data deletion request, Play policy notice.

## 11. Issue management
Labels: `type/*`, `sev/*`, `area/*`, `F-xx`. Boards: Backlog → Ready → In progress → In review → QA (staging) → Done. Weekly triage; security issues private; SLA from 07 §15.

## 12. Definition of Ready / Done
Ready: acceptance criteria written, designs linked (04), threat considered, test approach known. Done: see 09 §19.

## 13. Documentation upkeep
Docs live in `/docs`, versioned with code; PRs that change behavior update the relevant doc; quarterly doc review; architecture changes add an ADR in 05 §11.

## 14. Compliance and policy upkeep
Review Privacy Policy/Terms each release for data changes; bump `LEGAL_VERSION` → re-consent; keep Play Data Safety in sync (PRIV-09); annual security review and VAPT; track dependency licenses.

## 15. Roles (solo → team)
Solo: wear all hats but keep the checklist discipline (self-review next day, run all gates). Team: Tech lead (architecture), Security champion (CODEOWNER for auth/RLS), QA owner, Release manager, Product owner.

## 16. Communication
Release notes (users), status page or in-app banner (incidents), `support@` and `security@` mailboxes, privacy contact for rights requests (30-day SLA).
