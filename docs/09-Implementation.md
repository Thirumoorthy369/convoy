# 09 — Implementation Guide: Convoy

Step-by-step build plan with working code skeletons. Commands are for Windows Command Prompt; adapt paths. Verify package names/versions against current docs before installing (Expo and Supabase change often).

## 1. Prerequisites
Node LTS · Git · Android Studio (SDK + emulator) · JDK (as required by current RN) · Docker Desktop (Supabase local) · Supabase CLI (`npm i -g supabase` or `npx supabase`) · EAS CLI (`npm i -g eas-cli`) · accounts: Supabase, Expo, GitHub, SMTP provider, Sentry, Cloudflare (Turnstile).

## 2. Repository layout (monorepo-lite)
```
convoy/
├─ app/                         # Expo Router routes
│  ├─ (public)/index.tsx        # S02 landing
│  ├─ (public)/legal/[doc].tsx  # S25
│  ├─ (auth)/{signup,login,otp,forgot,consent}.tsx
│  ├─ (app)/(tabs)/{index,history,profile}.tsx
│  ├─ (app)/trip/[id]/{map,members,rally,alerts,settings}.tsx
│  └─ _layout.tsx               # guards
├─ src/
│  ├─ theme/{tokens.ts,ThemeProvider.tsx}
│  ├─ lib/{supabase.ts,secureStorage.ts,queue.ts,location.ts,realtime.ts,validators.ts}
│  ├─ features/{auth,trips,map,rally,alerts,sos,settings,legal}/
│  ├─ components/
│  └─ i18n/
├─ assets/legal/{privacy.md,terms.md}   # bundled (offline) copies of 12, 13
├─ supabase/
│  ├─ migrations/
│  ├─ functions/{otp-send,otp-verify,trip-join,notify,account-delete,data-export,_shared}/
│  ├─ tests/                    # pgTAP
│  ├─ config.toml
│  └─ seed.sql
├─ .github/workflows/
├─ docs/ (these 14 files)
├─ app.config.ts · eas.json · tsconfig.json · .env.example
```

## 3. Phase plan and milestones
| Phase | Deliverable | Exit test |
|---|---|---|
| P0 | Repo, CI, lint/test scaffolding, Supabase local, theme tokens | CI green |
| P1 | Landing (S02), theme, legal screens, signup/login/OTP/2FA, consent, onboarding | AUTH suite + RLS-06/04 |
| P2 | Trips, invites, deep links, roles, MapLibre map with foreground location | F-06–F-09 tests |
| P3 | Realtime Broadcast/Presence, rally, quick status, alerts, SOS, push | F-10–F-16 |
| P4 | Background location, adaptive sampling, offline queue, history/replay | EDGE-01…13, PERF-06 |
| P5 | Privacy controls, deletion/export, devices, hardening, VAPT fixes | PRIV, VAPT |
| P6 | Perf/load, polish, store assets, closed beta, readiness report | 10 gates |

## 4. Project bootstrap
```bat
npx create-expo-app@latest convoy
cd convoy
npx expo install expo-dev-client expo-location expo-task-manager expo-notifications expo-secure-store expo-sqlite expo-linking expo-localization expo-constants expo-device expo-haptics expo-battery expo-web-browser expo-file-system expo-sharing
npm i @supabase/supabase-js zustand @tanstack/react-query react-hook-form zod @hookform/resolvers @sentry/react-native react-native-mmkv
npm i @maplibre/maplibre-react-native
npm i -D jest jest-expo @testing-library/react-native msw eslint prettier eslint-plugin-security typescript
npx supabase init
npx supabase start
```
Create a dev build: `eas build --profile development --platform android` (or `npx expo run:android` locally).

`.env.example`
```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_TURNSTILE_SITE_KEY=
EXPO_PUBLIC_SENTRY_DSN=
```
Server-only secrets (Supabase secrets, **never** in `.env` shipped to app): `SERVICE_ROLE_KEY` (auto-provided in functions), `OTP_PEPPER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `NOTIFY_WEBHOOK_SECRET`, `TURNSTILE_SECRET`.

## 5. Theme implementation
`src/theme/tokens.ts`
```ts
export const light = { bg:'#F6F8FB', surface:'#FFFFFF', surfaceAlt:'#EEF2F7', border:'#D9E0E8', text:'#0F1720',
  textMuted:'#526071', primary:'#0A7C66', onPrimary:'#FFFFFF', accent:'#2563EB', success:'#1A8F4A',
  warning:'#B45309', danger:'#C62828', onDanger:'#FFFFFF' } as const;
export const dark = { bg:'#0B0F14', surface:'#131A22', surfaceAlt:'#1B2430', border:'#2A3644', text:'#E8EEF5',
  textMuted:'#9AA9BA', primary:'#2FD1AE', onPrimary:'#04211B', accent:'#6EA2FF', success:'#4ADE80',
  warning:'#FBBF24', danger:'#FF6B6B', onDanger:'#2B0000' } as const;
export type Colors = typeof light;
export const spacing = { xs:4, sm:8, md:12, lg:16, xl:24, xxl:32 } as const;
```
`src/theme/ThemeProvider.tsx`
```tsx
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { MMKV } from 'react-native-mmkv';
import { light, dark, Colors } from './tokens';
type Mode = 'light' | 'dark' | 'system';
const store = new MMKV();
const Ctx = createContext<{ colors: Colors; mode: Mode; scheme: 'light'|'dark'; setMode: (m: Mode)=>void }>(null as any);
export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const sys = useColorScheme() ?? 'light';
  const [mode, setModeState] = useState<Mode>((store.getString('theme.mode') as Mode) ?? 'system');
  const scheme = mode === 'system' ? sys : mode;
  const setMode = (m: Mode) => { store.set('theme.mode', m); setModeState(m); };
  const value = useMemo(() => ({ colors: scheme === 'dark' ? dark : light, mode, scheme, setMode }), [scheme, mode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
export const useTheme = () => useContext(Ctx);
```
(Note: MMKV needs a dev build, which this project already uses. Use AsyncStorage if you prefer.)

## 6. Supabase client with secure session storage
Supabase sessions can exceed SecureStore's size limits, so store an AES key in SecureStore and the encrypted session blob in AsyncStorage/MMKV (pattern from Supabase's Expo guidance; verify current docs).
```ts
// src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { secureStorage } from './secureStorage';
export const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});
AppState.addEventListener('change', s => s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh());
```
Never import or reference a service-role key in the app. CI check: grep the bundle for `service_role`.

## 7. Route guard (single source of truth)
```tsx
// app/_layout.tsx (simplified)
const { session, twofa, consentOk, ready } = useAuthState(); // twofa = JWT claim; consentOk = latest versions accepted
const segments = useSegments(); const router = useRouter();
useEffect(() => {
  if (!ready) return;
  const g = segments[0];
  if (!session && g !== '(public)' && g !== '(auth)') router.replace('/(public)');
  else if (session && !twofa && segments[1] !== 'otp') router.replace('/(auth)/otp');
  else if (session && twofa && !consentOk && segments[1] !== 'consent') router.replace('/(auth)/consent');
  else if (session && twofa && consentOk && (g === '(public)' || g === '(auth)')) router.replace('/(app)/(tabs)');
}, [ready, session, twofa, consentOk, segments]);
```
Decode `twofa` from `session.access_token` payload (display logic only; the server enforces via RLS).

## 8. Two-factor email OTP (SMTP)

### 8.1 Shared helpers `supabase/functions/_shared/otp.ts`
```ts
export const enc = new TextEncoder();
export async function hmac(key: string, msg: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name:'HMAC', hash:'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
export function randomCode(): string {            // uniform 6 digits, rejection sampling
  const buf = new Uint32Array(1);
  while (true) { crypto.getRandomValues(buf); if (buf[0] < 4_294_000_000) return String(buf[0] % 1_000_000).padStart(6,'0'); }
}
export function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false; let r = 0; for (let i=0;i<a.length;i++) r |= a[i]^b[i]; return r === 0;
}
```

### 8.2 `otp-send`
```ts
// supabase/functions/otp-send/index.ts
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer/mod.ts';   // pin a version + deno.lock
import { hmac, randomCode } from '../_shared/otp.ts';
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error:{ code:'METHOD' }}, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const jwt = req.headers.get('Authorization')?.replace('Bearer ','') ?? '';
  const { data: { user } } = await admin.auth.getUser(jwt);                 // verify token server-side
  if (!user) return json({ error:{ code:'AUTH_REQUIRED', message:'Please sign in again.' }}, 401);
  const body = Schema.parse(await req.json());                              // { purpose } via Zod, allowlist
  // rate limits: per account (5/h) and per IP (20/h) using public.rate_limits with atomic upsert (see 06)
  await enforceLimits(admin, user.id, ip(req));                             // throws 429 RATE_LIMITED with retry_after
  // cooldown: block if last challenge < 60 s old
  const code = randomCode();
  const id = crypto.randomUUID();
  const pepper = Deno.env.get('OTP_PEPPER')!;
  const hash = await hmac(pepper, `${id}:${user.id}:${body.purpose}:${code}`);
  await admin.from('otp_challenges').update({ consumed_at: new Date().toISOString() })
    .eq('user_id', user.id).eq('purpose', body.purpose).is('consumed_at', null);       // invalidate older
  await admin.from('otp_challenges').insert({ id, user_id: user.id, purpose: body.purpose,
    code_hash: toHex(hash), expires_at: new Date(Date.now()+10*60_000).toISOString(), ip: ip(req) });
  const smtp = new SMTPClient({ connection: { hostname: Deno.env.get('SMTP_HOST')!, port: Number(Deno.env.get('SMTP_PORT')), tls: true,
    auth: { username: Deno.env.get('SMTP_USER')!, password: Deno.env.get('SMTP_PASS')! } } });   // use 465 implicit TLS
  await smtp.send({ from: Deno.env.get('SMTP_FROM')!, to: user.email!, subject: 'Your Convoy verification code',
    content: `Your code is ${code}. It expires in 10 minutes. Never share it — Convoy staff will never ask for it.`,
    html: renderEmail(code, requestMeta(req)) });
  await smtp.close();
  await audit(admin, user.id, 'otp_sent', body.purpose);
  return json({ ok:true, challenge_id:id, cooldown:60 }, 202);                  // never return the code
});
```
Rules: never log `code`; email address masked in responses; failures return generic 502 and trigger alert; if SMTP fails, mark challenge consumed.

### 8.3 `otp-verify`
```ts
// 1) auth user from JWT; 2) load latest unconsumed, unlocked, unexpired challenge for (user, purpose)
// 3) ATOMIC attempt increment: update otp_challenges set attempts = attempts+1 where id=? and attempts < max returning *
//    (single SQL statement avoids parallel-guess races)
// 4) compute hmac and constant-time compare with stored hash
// 5) on mismatch: if attempts >= max → set locked_at; audit 'otp_locked'; return generic OTP_INVALID with attempts left
// 6) on success: set consumed_at; if purpose='login' → insert session_2fa(session_id from JWT, user_id);
//    if 'signup' → confirm email via admin API; if 'reset' → return short-lived reset grant;
//    optional trusted device: generate 32-byte random token, store SHA-256 hash, return raw token once.
// 7) client calls supabase.auth.refreshSession() to receive twofa=true in JWT.
```

### 8.4 Enable the token hook
Supabase Dashboard → Authentication → Hooks → Custom Access Token → select `public.custom_access_token_hook` (from 06 §6). Local: `config.toml` `[auth.hook.custom_access_token] enabled = true, uri = "pg-functions://postgres/public/custom_access_token_hook"`.

### 8.5 Client flow
```ts
await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
await supabase.functions.invoke('otp-send', { body: { purpose: 'login' } });
// on submit:
const { error } = await supabase.functions.invoke('otp-verify', { body: { purpose:'login', code, trust_device } });
if (!error) await supabase.auth.refreshSession();   // JWT now has twofa=true
```

### 8.6 Custom SMTP for Supabase Auth emails
Dashboard → Authentication → SMTP Settings: use the same provider (sender `no-reply@yourdomain`), enable CAPTCHA (Turnstile), lower email rate limits, and customize templates. Set SPF/DKIM/DMARC DNS records for the sender domain before launch.

## 9. Location, offline queue and realtime

### 9.1 Background task
```ts
// src/lib/location.ts
import * as Location from 'expo-location'; import * as TaskManager from 'expo-task-manager';
export const TASK = 'convoy-location';
TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error) return; const { locations } = data as { locations: Location.LocationObject[] };
  for (const l of locations) await enqueuePoint(l);          // SQLite write with monotonic seq
  await flushIfOnline();                                      // batch upload + Broadcast
});
export async function startSharing(tripId: string) {
  const fg = await Location.requestForegroundPermissionsAsync(); if (fg.status !== 'granted') throw new Error('PERM');
  // show prominent background disclosure UI BEFORE this call (Play policy)
  const bg = await Location.requestBackgroundPermissionsAsync();
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10,
    pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'Convoy is sharing your location', notificationBody: 'Tap to open. Stop sharing from the trip screen.', notificationColor: '#0A7C66' },
  });
}
```
Adaptive sampling: a controller adjusts `timeInterval/distanceInterval` by speed, battery and motion (restart updates when bracket changes).

### 9.2 Queue (SQLite)
```sql
create table if not exists queue(seq integer primary key autoincrement, trip_id text, kind text, payload text, created_at integer, attempts integer default 0);
```
Flush: select oldest 20 → POST via RPC `ingest_points(trip_id, points jsonb)` (server validates, `on conflict do nothing`) → delete on success; backoff on failure; SOS rows flushed first.

### 9.3 Realtime
```ts
const ch = supabase.channel(`trip:${tripId}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key: userId } } });
ch.on('broadcast', { event: 'pos' }, ({ payload }) => store.upsertPos(PosSchema.parse(payload)))
  .on('presence', { event: 'sync' }, () => store.setPresence(ch.presenceState()))
  .subscribe();
ch.send({ type:'broadcast', event:'pos', payload });
```
Fallback: if channel errors for > 15 s, poll `location_latest` every 10 s.

## 10. Notifications
Register token after 2FA (`expo-notifications`), upsert to `device_tokens`; Android channels (`sos`, `alerts`, `rally`, `social`); `notify` function sends via Expo push API, prunes `DeviceNotRegistered`; payload contains ids only (no coordinates); app fetches details after open.

## 11. Deep links
`app.config.ts`: `scheme: 'convoy'`, Android `intentFilters` with `autoVerify` for `https://convoy.example/join`. Host `/.well-known/assetlinks.json`. Validate `code` with Zod (`/^[0-9A-HJKMNP-TV-Z]{8}$/`); route through guards; call `trip-join`.

## 12. Public landing (S02)
Static, no permissions. Demo map: local scripted GeoJSON path animated with `requestAnimationFrame` (≤ 5 markers). Sections per 04 §5. Link to bundled legal docs. Theme toggle in header. Optional `expo export --platform web` for a marketing site.

## 13. Legal screens
Bundle `assets/legal/privacy.md` and `terms.md` (from 12, 13) with `LEGAL_VERSION` constants; render with a native Markdown renderer (no WebView). Consent screen writes `consents` rows; app compares latest versions from `app_config` → re-consent gate.

## 14. Privacy features
Ghost mode → set `profiles.ghost_mode`, stop task, publish "hidden" presence; precision `approx` → client rounds coordinates to ~500 m grid **before** sending; retention setting; deletion/export via functions with fresh OTP (`purpose: delete/export`).

## 15. Security hardening in code
`FLAG_SECURE` on OTP/login/delete screens (native module or `expo-screen-capture` `preventScreenCaptureAsync`); disable cleartext in `app.config.ts` (`android.usesCleartextTraffic: false`) and add `network_security_config`; `allowBackup: false`; ProGuard on; Sentry `beforeSend` scrubbing emails/coords; never log tokens; Zod on every inbound payload; rate-limited UI (disable buttons while pending).

## 16. app.config.ts essentials
```ts
export default { expo: { name:'Convoy', slug:'convoy', scheme:'convoy', version:'1.0.0',
  android:{ package:'com.yourname.convoy', permissions:['ACCESS_FINE_LOCATION','ACCESS_COARSE_LOCATION','ACCESS_BACKGROUND_LOCATION','FOREGROUND_SERVICE','FOREGROUND_SERVICE_LOCATION','POST_NOTIFICATIONS'],
    allowBackup:false, usesCleartextTraffic:false,
    intentFilters:[{ action:'VIEW', autoVerify:true, data:[{ scheme:'https', host:'convoy.example', pathPrefix:'/join' }], category:['BROWSABLE','DEFAULT'] }] },
  plugins:['expo-router','expo-secure-store','expo-sqlite',['expo-location',{ isAndroidBackgroundLocationEnabled:true, isAndroidForegroundServiceEnabled:true }],'expo-notifications','@sentry/react-native/expo'] } };
```

## 17. Testing setup
Jest (`jest-expo`), RNTL, MSW; Deno tests for functions (`deno test`); pgTAP via `npx supabase test db`; Maestro flows in `.maestro/` (login+OTP, create trip, join, SOS); k6 scripts in `load/`. Wire to CI (11).

## 18. Release steps
1. `eas build -p android --profile production` (AAB). 2. Upload mapping + source maps to Sentry. 3. Play internal → closed (≥ 12 testers, check current rule) → production staged rollout. 4. Complete Data Safety, background-location declaration (with demo video), content rating, privacy policy URL, account-deletion URL. 5. Tag release, attach readiness report (10).

## 19. Definition of Done (per feature)
Code + tests (unit/component/DB/E2E as applicable) · RLS and security tests · both themes verified · TalkBack pass · no new lint/audit findings · docs updated · feature flag/rollback plan · reviewed by CODEOWNER.
