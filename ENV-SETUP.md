# ENV-SETUP.md — How to get every credential for Convoy (step by step)

> Updated 2026-12-24. Steps marked **(checked)** were confirmed in the provider's official docs on that date. **(verify)** means not confirmed. Dashboards rename menus often, so use their search box if a menu is not where this says.
> **Golden rules:** never paste a secret into chat, a commit, an issue, a screenshot or a log. Public values (`EXPO_PUBLIC_*`) still end up inside the app bundle, so treat them as public — and never put anything secret in a variable starting with `EXPO_PUBLIC_`.

---

## 0. What you need, and when

**To try the app on your PC or phone today you need no keys at all.** Scripts fill them in (§1, §1b).

"Used now" says whether the code already reads it. Do not spend time or money on a "no" row yet.

| Variable / secret | Secret? | Used now? | Needed when | Section |
|---|---|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | public | yes (app) | going online | §2 |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the publishable key) | public | yes (app) | going online | §2 |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | **SECRET** | yes (server) | provided automatically, you set nothing | §2.5 |
| `OTP_PEPPER` | **SECRET** | yes (server) | going online | §3 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | **SECRET** (user, password) | yes (server) | going online | §4 |
| `APP_ANDROID_PACKAGE`, `APP_LINK_HOST` | not secret | yes (`app.config.ts`) | before the first store build | §11 |
| `GOOGLE_MAPS_API_KEY` | restrict it | **no, not wired** | Play Store build | §8b |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY`, `EXPO_PUBLIC_TURNSTILE_BASE_URL`, `TURNSTILE_SECRET` | public, public, **SECRET** | yes, off until set | before real users | §5 |
| `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | public-ish, **SECRET** | **no** | later | §6 |
| FCM service-account JSON, `google-services.json` | **SECRET**, config | **no, push not built** | later | §8 |
| `NOTIFY_WEBHOOK_SECRET` | **SECRET** | **no** | later | §3 |
| `EXPO_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` | **SECRET** (ref is not) | **no deploy workflow yet** | later | §7, §9 |

Never set `BREACH_CHECK` or `SMTP_INSECURE_LOCAL` online; they are for local development.

**Order to go online:** Supabase project (§2.1, §2.2) → domain → email provider (§4) → pepper (§3) → upload secrets (§3) → push database and functions (§2.3) → dashboard settings (§2.4) → put URL and key in `.env` → sign up with a real email.

Secrets live in three places only: git-ignored files on your PC, Supabase secrets, and EAS / GitHub encrypted secrets.

---

## 1. Start here: local development (needs NO paid accounts)

1. Open **Docker Desktop**. If it says "manually paused", click the whale icon in the tray → **Resume**.
2. Once only, create the local server secrets (never printed):
   ```
   node scripts/setup-local-functions-env.cjs
   ```
3. Start the local server (the first run downloads several GB):
   ```
   npx supabase start
   ```
4. Create `.env` for the app (public values only):
   ```
   npm run setup:app-env
   ```
5. Run the web preview with `npm run web`, or use a phone (§1b). Emails are not really sent: read the codes at http://127.0.0.1:54324.
6. Stop with `npx supabase stop`.

---

## 1b. Run it on your phone with Expo Go (no Android tools needed)

Needs: this PC and the phone on the same trusted Wi-Fi, Docker Desktop running, and the Expo Go app
on the phone (Android: Play Store). The app uses Expo SDK 58, so Expo Go must support SDK 58; if it
says the project is incompatible, see https://expo.dev/go.

```
npx supabase start
npm run setup:app-env -- --lan
npm run go
```

Scan the QR code (Android: inside Expo Go; iPhone: with the camera). If Windows asks about the
firewall, allow Node and Docker on **private** networks only. Sign-up and log-in codes arrive on the
PC at http://127.0.0.1:54324. Run `setup:app-env` again if the PC's address changes. The local stack
uses well-known development keys, so do not run it on public Wi-Fi. Stop it with `npx supabase stop`.

Manual test (BLOCKED-HUMAN until done on a real phone):
1. Sign up, enter the code from the PC, create a trip, open the map.
2. Before the system dialog appears, the app explains why. Allow: your dot appears and the map follows.
3. Drag the map: it stops following. Press "Follow me": it returns.
4. Turn phone location off and reopen the map: it says so. Deny permission: it offers settings.
5. Join the trip with the invite code from a second account or phone.

Not possible in Expo Go: background location and Android push notifications (they need an EAS build).

## 2. Supabase cloud project (staging first, production later)

Make **two separate projects**: `convoy-staging` and `convoy-prod` (docs/02 §6). Start with staging.

### 2.1 Create the account and project
1. Go to https://supabase.com → **Sign in** (GitHub login is fine) → turn on 2FA for the account (Account → Security).
2. **New project** → pick your organization → Name `convoy-staging` → set a **Database password** (use a password manager to generate it; you cannot read it again later, only reset it) → **Region**: the one nearest your users (docs suggest Mumbai `ap-south-1` or Singapore) → Create. Wait ~2 minutes.

### 2.2 Get the URL and the public key
1. Open the project → **Settings → API Keys** (checked). The **Connect** button at the top also shows the URL and key.
2. **Project URL** (`https://<ref>.supabase.co`) → `EXPO_PUBLIC_SUPABASE_URL`. The `<ref>` part is the **project ref**.
3. **Publishable key** (`sb_publishable_…`) → `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the variable keeps its old name).
4. Never copy a **secret** key (`sb_secret_…`) or the `service_role` key into the app, `.env`, chat or the repo.

> **Old keys are going away.** Supabase deprecates the `anon` and `service_role` keys in early 2027 (checked). This app's server functions still read `SUPABASE_SERVICE_ROLE_KEY`, so **do not disable the legacy keys yet** (D-036). Supabase does not say whether a brand-new project still gets legacy keys: if yours has none, get the code changed before deploying.

### 2.3 Link your PC to the project (for migrations and functions)
```bat
npx supabase login
npx supabase link --project-ref <your-project-ref>
```
- `login` opens a browser and stores a token in Windows Credential Manager — you do not copy it anywhere.
- `link` asks for the **database password** from §2.1 (type it in the terminal prompt; it is not stored in the repo).
- Push the database: `npx supabase db push`. Deploy all server functions: `npx supabase functions deploy`.

### 2.4 Auth settings you must set in the dashboard (docs/08 §7)
**Authentication →** (names may differ slightly):
- **Sign In / Providers → Email**: enable; **Minimum password length 12**; turn on **Leaked password protection** (this may require a paid plan — **verify**; if it does, the app uses a client-side HIBP k-anonymity check instead, see D-009).
- **Sign In / Providers → "Allow new users to sign up": OFF** (accounts are created only by our server function, D-025). Do not set `BREACH_CHECK` in hosted projects.
- **Multi-Factor**: turn TOTP and phone factors **off** (hosted projects enable TOTP by default; enrolling one lets a stolen password sign riders out).
- **Email → Confirm email**: on. **Secure email change**: on. **Secure password change**: on. Without these a stolen password goes further.
- **URL Configuration**: **Site URL** = your app link domain; **Redirect URLs** allowlist = only `convoy://...` and your HTTPS link domain. Nothing else.
- **Rate Limits**: lower email/OTP/sign-in limits.
- **Attack Protection / CAPTCHA**: turn on with provider **Turnstile** and the secret key, but only after the app has its site key (§5). On without the site key, every log-in is refused.
- **SMTP Settings**: paste the SMTP details from §4 (so Supabase Auth's own emails use your provider too).
- **Hooks → Custom Access Token**: select `public.custom_access_token_hook` after `db push`. Without it nobody gets past the code screen. Locally this is enabled by `supabase/config.toml` instead.
- **Hooks → Password Verification Attempt**: select `public.password_verification_attempt` (account lockout). Supabase offers this hook on **Team and Enterprise** plans only; without it rely on rate limits and CAPTCHA (D-031).
- **Sessions**: time-box 720 hours, inactivity timeout 336 hours. Needs the **Pro** plan or higher.
- After pushing migrations, check that reusing an old refresh token ends the session (AUTH-15, D-032).

### 2.5 Server keys (provided automatically, never copy them)
Supabase gives server functions `SUPABASE_URL`, the new `SUPABASE_SECRET_KEYS` and `SUPABASE_PUBLISHABLE_KEYS`, and the legacy `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` (checked). You set none of them, and secret names starting `SUPABASE_` are not allowed. If a server key leaks, revoke it under **Settings → API Keys** straight away.

### 2.6 Where to find "Project ref" and "DB password" later
- Project ref: Project Settings → **General** → Reference ID (also the subdomain of the URL).
- Lost DB password: Project Settings → **Database** → **Reset database password** (this breaks anything using the old one).

### 2.7 A Supabase personal access token (only for CI deploys)
Dashboard → click your avatar → **Account preferences** (or https://supabase.com/dashboard/account/tokens) → **Access Tokens** → **Generate new token** → name it `convoy-ci` → copy once → store as GitHub secret `SUPABASE_ACCESS_TOKEN` (§9). Never in `.env`.

---

## 3. Secrets you generate yourself (no website needed)

`OTP_PEPPER` is a random string you create (`NOTIFY_WEBHOOK_SECRET` is made the same way, but nothing uses it yet). Run:
```bat
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Use a **different** value for local, staging and production. Store each in your password manager immediately (a lost pepper just invalidates in-flight OTPs, which is acceptable per docs/11 §9).

Set them as Supabase secrets (the command reads from a git-ignored file so the values never appear in shell history):
1. Create `supabase/.env.staging` (git-ignored) with lines like:
   ```
   OTP_PEPPER=<value>
   SMTP_HOST=...
   SMTP_PORT=465
   SMTP_USER=...
   SMTP_PASS=...
   SMTP_FROM=Convoy <no-reply@yourdomain>
   ```
2. Push them: `npx supabase secrets set --env-file supabase/.env.staging --project-ref <ref>`
3. Check names only (values are hidden): `npx supabase secrets list --project-ref <ref>`. You can also add them by hand under **Edge Functions → Secrets** in the dashboard (checked).
4. Delete or protect the file afterwards if you like; rotate every 90 days (docs/08 §7).

---

## 4. SMTP provider for the email OTP (docs/02 §11)

Supabase server functions cannot connect out on ports 25 or 587 (checked), so use **port 465**. You need a domain you own to mail real users. Pick one provider:

### Option A — Resend (simple; recommended for staging)
1. https://resend.com → sign up → **Domains → Add Domain** → enter your sender domain (e.g. `mail.yourdomain.com`) → add the **SPF, DKIM** (and later DMARC) DNS records Resend shows at your DNS host → click **Verify**. *Without a domain you can only send test mail to your own address from `onboarding@resend.dev` — fine for a first smoke test, not for real users.*
2. **API Keys → Create API Key** (permission: *Sending access*, scoped to the domain). Copy it once.
3. SMTP values: `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=465`, `SMTP_USER=resend`, `SMTP_PASS=<the API key>` (checked), `SMTP_FROM=Convoy <no-reply@mail.yourdomain.com>`.

### Option B — Brevo (docs' dev default)
1. https://www.brevo.com → sign up → complete sender verification.
2. Open https://app.brevo.com/settings/keys/smtp → **SMTP** tab → generate an **SMTP key** (not an API key). The login shown there is `SMTP_USER`, the key is `SMTP_PASS`, `SMTP_PORT=465` (checked). Copy the host shown on that tab (usually `smtp-relay.brevo.com`, verify).
3. **Senders, Domains** → authenticate your domain (DKIM/SPF).

### Option C — Amazon SES (docs' production default)
1. AWS console → **SES** → pick region → **Verified identities → Create identity** (your domain; add the DKIM CNAMEs) → request **production access** (new accounts are sandboxed).
2. **SMTP settings → Create SMTP credentials** (these are *not* your IAM access keys; the console generates a dedicated SMTP user/password). Host `email-smtp.<region>.amazonaws.com`, port **465**.

### Option D — Gmail App Password (local/dev experiments ONLY)
Turn on 2-Step Verification on a dedicated Gmail account → Google Account → Security → **App passwords** → create → use `smtp.gmail.com`, port 465, your Gmail address, the 16-char app password. Not for real users.

### Required before launch (not code)
- **SPF, DKIM, DMARC** DNS records for the sender domain, start `p=none` → `quarantine` → `reject`.
- A **second provider** configured for failover (docs/05 §10). 
- Send yourself a test mail, open **Show original / headers**, confirm SPF, DKIM and DMARC say `pass` and attach that to the readiness report (task P6-11).

---

## 5. Cloudflare Turnstile (CAPTCHA)

The app and server support it; it is **off until you set the keys**. Without it, log-in and sign-up can be scripted. Test keys that need no account: site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA` (they accept everyone, so never use them for real users).

1. https://dash.cloudflare.com → sign up (free) → left menu **Turnstile** → **Add widget**.
2. Name `convoy-staging`; **Widget mode**: *Managed*; **Hostname Management**: add the host name of `EXPO_PUBLIC_TURNSTILE_BASE_URL` (your domain, or `localhost` if you leave it unset) and your web app's host if you publish one.
3. Create → you get a **Site Key** (public) and a **Secret Key** (SECRET).
4. Turn all three on together:
   - app `.env` / EAS: `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (and optionally `EXPO_PUBLIC_TURNSTILE_BASE_URL=https://your-domain`), then rebuild the app;
   - server: `npx supabase secrets set TURNSTILE_SECRET=...` (or in your `supabase/.env.<env>` file, §3);
   - Supabase dashboard → **Authentication → Attack Protection** → enable, provider *Turnstile*, paste the secret.
5. On a real phone, check log-in, sign-up, "Resend code" and password reset. The box is a small web view (D-040) and has not been tried on a device.

---

## 6. Sentry (crash reporting)

**Not added to the app yet.** Nothing to do until it is.

1. https://sentry.io → sign up → create an **Organization**.
2. **Projects → Create Project** → platform **React Native** → name `convoy-app`. (Create a second project, platform **Deno** or generic, named `convoy-functions`, for Edge Functions.)
3. DSN: **Settings → Projects → convoy-app → Client Keys (DSN)** → copy → `EXPO_PUBLIC_SENTRY_DSN`. (A DSN only allows sending events; it is safe to ship but still keep it out of git.)
4. Auth token for uploading source maps/mapping files: **Settings → Developer Settings → Organization Tokens** → **Create New Token** (scope: release/source-map upload) → copy once → `SENTRY_AUTH_TOKEN` as an **EAS secret** and **GitHub secret** only (§7, §9). Also note your org slug and project slug (`SENTRY_ORG`, `SENTRY_PROJECT`).
5. In Sentry **Settings → Security & Privacy**: enable *Data Scrubber* and *Prevent Storing of IP Addresses* (the app also scrubs in code).

---

## 7. Expo / EAS (builds, updates, push)

1. https://expo.dev → **Sign up** → enable 2FA.
2. Install and log in on your PC:
   ```bat
   npm i -g eas-cli
   eas login
   ```
3. In the project folder: `eas init` → this creates the project on expo.dev and writes its **project ID** into app config (the ID is not secret).
4. Build-time variables. Current command is `eas env:set` (checked). Visibility is `plaintext`, `sensitive` or `secret`; anything `EXPO_PUBLIC_` is visible inside the app and cannot be `secret`.
   ```
   eas env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --environment preview --visibility plaintext
   eas env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <publishable key> --environment preview --visibility plaintext
   ```
   Repeat with `--environment production` and the production project's values.
5. A **robot access token** for GitHub Actions: https://expo.dev → **Account settings → Access tokens → Create token** → copy once → GitHub secret `EXPO_TOKEN` (§9).

---

## 8. Push notifications: Firebase Cloud Messaging through Expo

**Push is not built yet**, and it does not work in Expo Go on Android.

1. https://console.firebase.google.com → **Add project** (Google Analytics is not needed).
2. **Project settings → General → Add app → Android**, with your real package name (§11). Download `google-services.json`; keep it out of git. It is referenced as `android.googleServicesFile` in the app config (checked).
3. **Project settings → Service accounts → Generate new private key → Generate key** (checked). This JSON **is a secret**.
4. https://expo.dev → your project → **Project settings → Credentials → Android** → pick the application identifier → **FCM V1 service account key → Add → Upload new key → Save** (checked). Then delete the downloaded file or keep it in your password manager.

---

## 8b. Google Maps key (only for a Play Store build)

Expo Go needs no key (checked). A store build's Android map stays blank without one.

1. https://console.cloud.google.com/apis → create a project → enable **Maps SDK for Android** (checked). Google also asks for a billing account (verify current pricing).
2. Get the app's **SHA-1**: Play Console → **Test and release → App integrity → Play app signing → Settings → App signing key certificate**. For EAS test builds: expo.dev → project → **Credentials → Android keystore** (checked).
3. https://console.cloud.google.com/apis/credentials → **Create credentials → API key** → restrict to **Android apps** → add your package name and SHA-1 (checked). The key ships inside the app, so this restriction is what protects it.
4. **The app does not read the key yet.** Before the first store build, `app.config.ts` needs the `react-native-maps` plugin with `androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY`, and the variable must be set with `eas env:set`.

---

## 9. GitHub (CI) secrets

Repo → **Settings → Secrets and variables → Actions → New repository secret** (add to an *Environment* named `staging`/`production` for approval gates):

| Secret | Where you got it |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | §2.7 |
| `SUPABASE_DB_PASSWORD` | §2.1 |
| `SUPABASE_PROJECT_REF` (staging, prod separately) | §2.6 |
| `EXPO_TOKEN` | §7 step 5 |
| `SENTRY_AUTH_TOKEN` | §6 step 4 |

Also turn on: branch protection on `main`, required reviews, **secret scanning + push protection**, Dependabot alerts, and 2FA for every contributor (docs/08 §7 item 11).

---

## 10. Google Play and app signing (you do these; the loop cannot)

1. https://play.google.com/console → create a developer account (one-time registration fee; identity verification; for new personal accounts Google currently requires a closed test with a minimum number of testers before production **(verify the current rule)**).
2. **Create app** → fill the declarations later with the loop's checklists (Data Safety, background-location declaration + demo video, content rating, privacy-policy URL, **account-deletion URL**).
3. Signing: let **EAS manage the Android keystore** (`eas credentials` → Android → keystore). Download a **backup copy** of the upload keystore and store two encrypted copies offline (docs/11 §9). Turn on **Play App Signing**.
4. `eas submit` needs a **Google service account JSON** with Play Console access: Google Cloud console → create a service account → in Play Console **Users and permissions → Invite new user** with that service account's email and release permissions → create a JSON key → upload it to EAS (`eas credentials`) rather than keeping it on disk.

---

## 11. Decisions only you can make (needed for deep links and store)

| Item | What to provide | Why |
|---|---|---|
| Real Android **package id**, e.g. `com.<yourname>.convoy` | final string, cannot change after publishing | `app.config.ts`, FCM app, Play listing |
| Real **domain** for links/legal/security.txt (replaces `convoy.example`) | domain you own + DNS access | `https://<domain>/join/<code>` App Links, `/.well-known/assetlinks.json`, SPF/DKIM/DMARC, privacy URL, deletion URL |
| **assetlinks.json SHA-256 fingerprint** | from Play Console → Setup → App signing → *App signing key certificate* SHA-256 (and your upload key's) | Android verifies your domain owns the app |
| Legal placeholders `[COMPANY]`, `[ADDRESS]`, `[privacy@…]`, `[support@…]`, jurisdiction | your details + a lawyer's review | docs/12, 13 are drafts |
| Mailboxes `support@`, `privacy@`, `security@` | create at your email host | policy + `security.txt` |

Invite links and QR codes use the app's own `convoy://join/<code>` address today (`exp://…` in Expo Go). Many chat apps do not make such links tappable, and another app could claim the same scheme, so switch to `https://<domain>/join/<code>` once the domain and `assetlinks.json` exist.

---

## 12. Quick verification checklist (no secrets are printed)

Run these after each section; they only confirm that things exist.

| Check | Command / action | Expect |
|---|---|---|
| Docker running | `docker info` | server version printed |
| Local stack up | `npx supabase status` | API URL + keys listed |
| `.env` is ignored | `git check-ignore -v .env` | a `.gitignore` rule line |
| No service key in app code | `findstr /S /I "service_role" app src` | no matches |
| `.env` is complete and safe | `npm run check:env` | `env check OK` |
| Secrets uploaded (names only) | `npx supabase secrets list --project-ref <ref>` | `OTP_PEPPER`, `SMTP_*`, … |
| EAS vars set | `eas env:list --environment preview` | names present, secrets masked |
| Cloud link works | `npx supabase projects list` | your project is listed |
| Real OTP email | request a login code in the staging app | mail arrives, headers show SPF/DKIM/DMARC pass |

---

## 13. If a secret leaks (act fast)

1. **Revoke/rotate it at the provider** first (Supabase key/JWT secret, SMTP key, Sentry/Expo/GitHub token, Firebase service-account key, Turnstile secret).
2. Regenerate the replacement, update §3's secrets file, `supabase secrets set …`, update EAS/GitHub secrets.
3. If it was committed: rotating is mandatory (removing it from history is not enough). Tell the loop so it can add a regression check and a postmortem note.
4. Rotating `OTP_PEPPER` invalidates in-flight codes (10-minute TTL) — acceptable; do it off-peak.
5. Follow the incident steps in docs/11 §10.

## 14. What the loop will do vs. what you do

| The loop (automatic) | You (human) |
|---|---|
| Code, migrations, tests, local Supabase, `.env.example`, scripts, CI workflow files | Create cloud accounts/projects, copy public keys into `.env`/EAS, run `supabase login/link`, set Supabase and GitHub secrets, DNS records, Play Console, real-device testing |
| Mark tasks `BLOCKED-HUMAN` with the exact section of this file | Tell the loop when a section is done so the task can proceed |
