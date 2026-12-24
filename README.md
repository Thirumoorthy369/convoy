# Convoy

A mobile app for group rides: make a trip, invite friends, and keep track of each other on the road.
Built with Expo (React Native) and Supabase. Android first; iPhone is untested.

> **Status: unfinished, and not ready for real users.** Accounts, trips, invites, profiles and a
> basic map work. Live location sharing, alerts and SOS are not built yet. The code is shared so that
> others can finish it. The original author is no longer actively building it, so
> contributions and forks are welcome.

## What works today

**Accounts**

- Sign up and log in with a password plus a 6-digit code sent by email
- Password reset, lockout after repeated wrong passwords, optional trusted device
- Terms and privacy consent, first-run setup, light and dark theme, public landing page

**Trips**

- Create a trip with a name, destination, map pin and start time
- Invite riders with an 8-character code, a link or a QR code, with an expiry and a use limit
- Join from a link, which always asks first and still works after signing up
- Roles: owner, co-leader, rider. Promote, hand over ownership, remove, ban, leave
- Start and end a trip; change its name, destination, alert thresholds and rider limit

**Profile and map**

- Name, vehicle, photo and an emergency contact that only you can see
- Your own position, a destination marker, "Show all" and a list of riders

## What is not built

| Area                 | Missing                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| Live group features  | Other riders on the map, quick messages, rally points, falling-behind and lost-signal alerts, SOS, push    |
| Screen-off riding    | Background location, offline queue, trip history and replay                                                |
| Privacy and account  | Hide me, approximate location, data retention, delete account, download data, devices, change email        |
| Safety and hardening | Report or block, update and maintenance screens, crash reporting, app hardening, incident documents        |
| Quality              | Load and speed tests, accessibility and screenshot checks, end-to-end journeys, Play Store checklist       |

[PROGRESS.md](PROGRESS.md) lists every task with its status. Tasks marked `TODO` are free to pick up;
tasks marked `BLOCKED-HUMAN` need an account, a key, a domain or a real device.

Never tested on a real phone: the photo picker, date picker, destination pin and QR scanning.

## Known security issues

Fix these, or accept them knowingly, before running this for real users.

- Log-in timing and Supabase's own sign-in endpoint can reveal whether an email has an account.
- There is no CAPTCHA on sign-up or log-in.
- The lockout after wrong passwords works locally, but a hosted Supabase project runs it only on the
  Team or Enterprise plan (D-031 in [DECISIONS.md](DECISIONS.md)).
- Someone who knows your email can still cancel a password-reset code with five wrong guesses.
- Someone who knows your password can sign you out everywhere.
- A low-risk timing problem during password reset has not been reproduced or fixed.
- Two high-severity dependency warnings are accepted for now (see D-013 in [DECISIONS.md](DECISIONS.md)).

The privacy policy and terms in `docs/` are **drafts with placeholders**. A lawyer has not reviewed them.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24, [Docker Desktop](https://www.docker.com/products/docker-desktop/)
and Git. No paid account or key is needed: the server runs on your own machine.

**First time only**

```sh
git clone https://github.com/Thirumoorthy369/convoy.git
cd convoy
npm ci
node scripts/setup-local-functions-env.cjs
```

**Start the server** (Docker Desktop must be running; the first start downloads a lot)

```sh
npx supabase start
```

**Then run the app, one of two ways**

On a phone, with the [Expo Go](https://expo.dev/go) app, on the same private Wi-Fi:

```sh
npm run setup:app-env -- --lan
npm run go
```

In a browser, as a development preview (no map, date picker or pin; a refresh signs you out):

```sh
npm run setup:app-env
npm run web
```

Sign up with any made-up email address. The codes are not really sent: read them at
<http://127.0.0.1:54324>.

**Stop:** press `Ctrl+C` in the app's terminal, then `npx supabase stop`. Your test data is kept.

Use the local server only on a network you trust: it uses well-known development keys.

## Tests

```sh
npm run verify            # type check, lint, format, secret scan and app tests
npx supabase test db      # database rules (needs a clean database: npx supabase db reset erases it)
npm run test:integration  # real requests against the running local server
npm run test:functions    # server functions (needs Deno)
```

## How it is put together

| Folder      | What is in it                                             |
| ----------- | --------------------------------------------------------- |
| `app/`      | Screens' addresses (Expo Router)                          |
| `src/`      | Screens, components, theme and texts                      |
| `supabase/` | Database changes, server functions and database tests     |
| `__tests__/`| App tests and real-server tests                           |
| `docs/`     | The full plan: requirements, design, security, test cases |
| `scripts/`  | Helpers for checks and local setup                        |

Every table has row-level security, and the database itself requires the email code before it shows
anyone's data. Codes are stored only as hashes. The app holds only the public key.

## Contributing

1. Pick a `TODO` task in [PROGRESS.md](PROGRESS.md) and read the matching part of `docs/`.
2. Write a failing test first, then the code.
3. A new table needs row-level security that requires the second factor, plus database tests.
4. Never commit keys or passwords. Keep dependency versions exact (`npm run pin`).
5. Make sure `npm run verify` passes, then open a pull request.

Please report security problems privately rather than in a public issue ([SECURITY.md](SECURITY.md)).

To put it on a real server, see [ENV-SETUP.md](ENV-SETUP.md) for the accounts and keys you would need.

## Licence

[MIT](LICENSE). You may use, change and share the code; it comes with no warranty.
