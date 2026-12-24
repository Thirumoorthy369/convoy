# 04 — UI / UX Design: Convoy

Version 1.0 · Screens use IDs from 03-AppFlow §13.

## 1. Design principles
1. **Glanceable** — usable in 2 seconds, one-handed, in sunlight or at night.
2. **Safety first** — SOS reachable but hard to trigger by accident.
3. **Honest privacy** — always show when location is being shared and with whom.
4. **Calm by default** — color and motion signal state, not decoration.
5. **Accessible** — AA contrast, 48 dp targets, screen-reader labels, scalable text.

## 2. Design tokens

### 2.1 Color (semantic tokens → light / dark)
| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | #F6F8FB | #0B0F14 | App background |
| `surface` | #FFFFFF | #131A22 | Cards, sheets |
| `surfaceAlt` | #EEF2F7 | #1B2430 | Inputs, chips |
| `border` | #D9E0E8 | #2A3644 | Dividers |
| `text` | #0F1720 | #E8EEF5 | Primary text |
| `textMuted` | #526071 | #9AA9BA | Secondary text |
| `primary` | #0A7C66 | #2FD1AE | Brand, primary buttons |
| `onPrimary` | #FFFFFF | #04211B | Text on primary |
| `accent` | #2563EB | #6EA2FF | Links, focus |
| `success` | #1A8F4A | #4ADE80 | Live status |
| `warning` | #B45309 | #FBBF24 | Weak signal |
| `danger` | #C62828 | #FF6B6B | SOS, destructive |
| `onDanger` | #FFFFFF | #2B0000 | Text on danger |
| `overlay` | rgba(15,23,32,.5) | rgba(0,0,0,.65) | Modals |
Contrast check required in CI (script computes ratios; fail < 4.5:1 for text, < 3:1 for UI components).

### 2.2 Typography
Font: Inter (or system default for performance). Scale (sp): Display 32/40 · H1 24/32 · H2 20/28 · Body 16/24 · Small 14/20 · Caption 12/16. Weights 400/500/600/700. Respect system font scale up to 200%; clamp critical controls with `maxFontSizeMultiplier={1.4}`.

### 2.3 Spacing, radius, elevation, motion
Spacing scale: 4, 8, 12, 16, 24, 32, 48. Radius: 8 (inputs), 12 (cards), 20 (sheets), 999 (pills). Elevation: 0/2/6 (Android `elevation`), borders in dark mode instead of shadows. Motion: 150 ms (micro), 250 ms (transitions), ease-out; respect reduce-motion (disable pulses/parallax).

## 3. Theme system
- Modes: `light`, `dark`, `system` (default). Stored in MMKV/AsyncStorage key `theme.mode`.
- `ThemeProvider` exposes `colors`, `mode`, `setMode`. All components read tokens — **no hardcoded colors**.
- Status bar and Android navigation bar styles follow theme; splash has light/dark variants.
- Map style follows theme (light/dark tile style JSON).
- Screenshots in both themes are a release gate (visual regression, see 07).
- Toggle available on S02 (header), S21/S22.

## 4. Component library
Button (primary, secondary, ghost, danger; sizes; loading), IconButton, TextField (label, helper, error, secure toggle), OtpInput (6 boxes, paste support, auto-advance, SMS/email autofill hint off), PasswordStrengthMeter, Checkbox/Switch, Chip (status), Avatar (initials fallback), Card, ListItem, BottomSheet, Dialog, Toast/Banner, SegmentedControl, Badge, Skeleton, EmptyState, ErrorState, MapMarker (member, rally, SOS), RosterRow, HoldButton (SOS), Stepper, ThemeToggle.
Each component: states (default, pressed, disabled, focus, error, loading), accessibility role/label, and a Storybook/preview entry.

## 5. Screen designs (wireframes)

### S02 — Public Landing Dashboard (before login/sign-up)
```
┌────────────────────────────────────┐
│ Convoy                    ☀/🌙  Log in│
├────────────────────────────────────┤
│  Never lose your group on the road │
│  Live map · Rally points · SOS     │
│  [ Create free account ]  [ Log in ]│
│                                    │
│ ┌──── LIVE DEMO (simulated) ──────┐│
│ │  map with 5 moving markers      ││
│ │  chips: ●Ravi 62km/h  ●Meena OK ││
│ │  "Demo data — no location used" ││
│ └─────────────────────────────────┘│
│  How it works:  ① Create ② Invite ③ Go │
│  Features grid: Live map | Rally | SOS │
│                 Offline | Privacy | Replay│
│  Trust strip: Two-factor login · Ghost mode · Delete anytime │
│  FAQ (3 items)                      │
│ Privacy Policy · Terms · Contact    │
└────────────────────────────────────┘
```
Requirements: no permissions requested; renders < 2 s; demo animation is a local scripted path; CTA buttons sticky on small screens; fully usable in both themes; Expo Web export optional for marketing.

### S03 — Sign up
Fields: Display name, Email, Password (strength meter + show/hide), Confirm. Checkbox: "I agree to the Terms and Privacy Policy" (links open S25) — required. Turnstile widget. Button disabled until valid. Inline errors under fields. Footer: "Already have an account? Log in".

### S05 / S07 — OTP screen
Title "Check your email", subtitle shows masked email (r***@gmail.com). Six large boxes (auto-focus, paste whole code), countdown "Code expires in 09:41", "Resend code" (disabled for 60 s), "Use a different account". Checkbox (S07 only): "Trust this device for 30 days". Errors: "That code isn't right. 3 attempts left." Accessibility: announce errors via live region.

### S06 — Login
Email, Password, "Forgot password?", button, Turnstile appears after failures, link to Sign up. Never reveal which field was wrong.

### S10 — Home (My Trips)
Header "Your trips" + avatar. Sections: Active (card with live status, members live count, "Open map"), Upcoming, Past (History). FAB: "+ Create" and "Join with code". Empty state: illustration + "Start your first convoy".

### S13 — Trip: Live map
Full-bleed map. Top overlay: trip name, status pill (Live), battery-saver icon. Bottom sheet (draggable, 3 snap points): roster with status chips, speed, last seen. Floating buttons right: Locate me, Fit all, Layers. Left bottom: **SOS** (red, hold). Bottom bar tabs: Map · Members · Rally · Alerts. Markers: avatar circles with ring color = state; heading arrow; stale = dashed ring.

### S14 — Members
List with role badges, status, distance from you, actions (promote, mute, remove) for leaders. Invite button at top.

### S15 — Rally points
List + map mini-preview; "+ Add rally" sheet (type icons: Fuel, Food, Meet, Rest, Hazard; label; note); each row: distance, ETA hint (straight-line), "I'm here" check-in, avatars of arrived members.

### S16 — Alerts / SOS
Timeline of alerts (falling behind, signal lost, SOS) with severity color and acknowledge buttons. SOS detail: map, battery, time, Acknowledge / Navigate / Call.

### S17 — Trip settings
Name, destination, thresholds (falling-behind km, signal-lost seconds), invite management (codes, expiry, max uses, revoke), member limit, end trip (confirm), leave trip.

### S18/S19 — History and replay
Cards with distance, duration, stops, date. Replay: polyline, play/pause, speed 1×/4×/16×, scrubber, member toggles.

### S20–S24 — Profile and settings
Profile (name, avatar, vehicle, emergency contact). Settings list: Appearance (Light/Dark/System with live preview), Notifications (per channel), Privacy controls, Devices and sessions, Legal, Delete/Export, App version. Danger zone styled with `danger` token.

### S25 — Legal viewer
Scrollable document with table of contents, version/date, "Download as PDF" optional, themed typography. Re-consent mode shows "Accept and continue" only after scroll-to-end or explicit tap.

### S26 — Delete / Export
Clear summary of what is erased/kept (audit minimal records), required password + OTP, typed confirmation, irreversible warning.

### S27 — Update required / Maintenance
Illustration, message, "Update" (store link) or "Try again".

## 6. Permission UX
Pre-prompt screens (S09/S13) explain before OS dialogs:
1. **Location while using the app** → value statement + "Continue".
2. **Always allow (background)** → separate screen, prominent disclosure text: "Convoy collects location data in the background while a trip is active to show your position to trip members, even when the app is closed or not in use." Must be shown **before** the OS prompt (Play policy). Offer "Only while app is open" alternative.
3. **Notifications** → explain SOS and rally alerts.
Denied state: card with "Open settings" and degraded-mode description.

## 7. Map design
Tile style light/dark variants; 3D off by default; marker clustering when > 15 members within 50 px; heading arrows; accuracy circle optional; rally icons distinct shapes (not color-only) for color-blind users; attribution visible (OSM/tile provider license).

## 8. Accessibility checklist
- Roles/labels on all controls; roster rows read "Ravi, live, 62 kilometers per hour, 1.2 kilometers ahead".
- Focus order logical; OTP boxes announced as one field of 6 digits.
- Not color-only: status uses icon + text.
- Touch target ≥ 48×48 dp; spacing ≥ 8 dp.
- Text scaling to 200% without clipping on critical screens.
- Reduce motion respected; no flashing > 3 Hz.
- TalkBack walkthrough of S02→S13 in the test plan.

## 9. Content and microcopy rules
Plain language, no jargon, no blame. Examples: "That code isn't right" (not "Authentication failed"); "We emailed a 6-digit code to r***@gmail.com"; SOS: "This alerts your convoy. It does not call emergency services."

## 10. Responsive and device support
Phones 320–480 dp primary; tablets use two-pane (map + roster); landscape supported on S13; foldables: respect window size changes; safe areas and edge-to-edge handled with insets.

## 11. Assets
App icon (adaptive: foreground, background, monochrome), notification small icon (monochrome), splash (light/dark), store graphics (feature 1024×500, screenshots in both themes), illustrations (SVG, tinted via tokens).

## 12. Design QA gates
- Contrast script passes in both themes.
- Screenshot diff on S02, S06, S07, S10, S13, S21 in light/dark at 3 font scales.
- TalkBack and large-text manual pass.
- Low-end device (2 GB RAM) smoothness check on S13 with 30 simulated markers.
