# Convoy — Privacy Policy

**Version:** 1.0 · **Effective date:** [DATE] · **Operator:** [COMPANY / YOUR NAME], [ADDRESS] · **Contact:** [privacy@yourdomain]

> DRAFT TEMPLATE — not legal advice. Replace placeholders and have a qualified lawyer review it for your jurisdictions (e.g., India DPDP Act, EU/UK GDPR, CCPA) before publishing.

## 1. Summary
Convoy shows your live location to the people in a trip you join, so groups can stay together. We collect only what the app needs, share location only inside active trips, let you pause sharing anytime, and let you delete your account and data.

## 2. Who can use Convoy
Convoy is for people **18 or older**. We do not knowingly collect data from children. If you believe a child has used the app, contact us and we will delete the account.

## 3. Data we collect
| Category | Examples | Why | Required? |
|---|---|---|---|
| Account | Email, display name, password (stored as a salted hash by our auth provider) | Create and secure your account | Yes |
| Verification | One-time codes sent to your email (we store only a cryptographic hash, briefly), device/trusted-device tokens (hashed) | Two-factor sign-in and security | Yes |
| Profile (optional) | Avatar, vehicle label, emergency contact name and phone | Personalize trips; help your group | No |
| Location | Precise or approximate location, speed, heading, accuracy, battery level, timestamps | Show your position to trip members, alerts, route history | Only while you share in an active trip |
| Trip content | Trip names, rally points, quick status, alerts, SOS events | Core features | Yes (for trips you use) |
| Device | Push notification token, app version, device model/OS (diagnostics) | Notifications, support, security | Yes |
| Diagnostics | Crash reports and error logs with personal data removed | Fix bugs | Yes (can be limited in settings where available) |
| Security logs | Login failures, verification events, IP-derived region | Prevent abuse and fraud | Yes |

We do **not** sell personal data, use advertising IDs, or use your data to train AI models.

## 4. Location data — important details
- Location is collected **only when you start or join an active trip and sharing is on**. 
- With "Always allow" permission, Convoy collects location **in the background while a trip is active, even when the app is closed or not in use**, to show your position to trip members. A persistent notification shows when sharing is on.
- Trip members (and, for history, trip leaders) can see your location during the trip. You can use **Ghost mode** to pause sharing, choose **approximate** precision, or leave the trip at any time. Sharing stops when a trip ends.
- We store a live "latest position" during the trip and optional route history ("breadcrumbs"). You choose how long route history is kept after a trip (0, 7, or 30 days).
- SOS alerts send your last position to the other members of that trip. **SOS does not contact emergency services.**
- Push notifications never include your precise coordinates.

## 5. How we use data
Provide and secure the service; show live trips and alerts; send verification emails and notifications; prevent abuse; fix bugs and improve reliability; meet legal obligations.

## 6. Legal bases (where applicable)
Contract (providing the service), consent (location, notifications, optional features — withdrawable anytime in settings or OS), legitimate interests (security, diagnostics), and legal obligation.

## 7. Who we share data with
- **Other trip members** — as described above.
- **Service providers (processors)** acting on our instructions: hosting and database/authentication ([Supabase]), email delivery ([SMTP provider]), push notifications ([Expo / Google Firebase Cloud Messaging]), crash reporting ([Sentry]), bot protection (Cloudflare Turnstile — on the log-in, sign-up and password-reset screens it receives your IP address and details of your device or browser), and map tiles ([tile provider] — your device requests map images; avoid sending your identity).
- **Legal/safety**: if required by law or to protect rights and safety.
No sale of data. No advertising partners.

## 8. International transfers
Your data may be processed in [REGION(S)] by our providers. Where required, we rely on appropriate safeguards (e.g., standard contractual clauses).

## 9. Retention
| Data | Retention |
|---|---|
| Account/profile | Until you delete your account |
| Live position | During the trip and up to 24 h after |
| Route history | Your setting (0 / 7 / 30 days after trip end) |
| Verification codes | Up to 24 hours (hashed) |
| SOS records | Up to 1 year (anonymized if you delete your account) |
| Security/audit logs | Up to 1 year |
| Consent records | Kept as a legal record, pseudonymized |
| Backups | Up to [35] days then overwritten |

## 10. Your rights and controls
Access and export your data; correct it; delete your account; withdraw consent; object or restrict processing; complain to a regulator. In the app: **Settings → Privacy** (ghost mode, precision, retention), **Settings → Delete account / Export data**. Or email [privacy@yourdomain]; we respond within 30 days. Account deletion removes your data within 30 days (access is disabled immediately).

## 11. Security
We use encryption in transit, access controls and row-level security, hashed verification codes and tokens, short-lived sessions, two-factor sign-in via email codes, rate limiting, logging and regular security testing. No system is perfectly secure; protect your email account and device, and never share verification codes. Report vulnerabilities to [security@yourdomain].

## 12. Your choices on your device
You can revoke location and notification permissions in system settings at any time; some features will stop working.

## 13. Third-party links and maps
Map data © OpenStreetMap contributors / [provider]. Third-party services have their own policies.

## 14. Changes to this policy
We will post changes in the app and ask for renewed consent where required. The version and date are shown above.

## 15. Contact and grievance
[COMPANY], [ADDRESS] · [privacy@yourdomain] · Grievance Officer (if required in your jurisdiction): [NAME, EMAIL].
