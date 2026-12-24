// Client-side checks for fast feedback. The server enforces the same rules (and checks breaches).
import { z } from 'zod';

const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));
/** Something a person could see, and nothing that breaks or reorders a line (public.is_clean_text). */
export const isCleanText = (text: string) =>
  !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text) &&
  text.replace(/[\s\u200b-\u200f\u2060-\u2064\ufeff]/g, '') !== '';
const Name = z.string().trim().min(2).max(40).refine(isCleanText);

/** A typed number within bounds; a comma counts as the decimal point. */
const numberFrom = (pattern: RegExp, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((x) => x.replace(',', '.'))
    .pipe(z.string().regex(pattern))
    .transform(Number)
    .pipe(z.number().min(min).max(max));
const whole = (min: number, max: number) => numberFrom(/^\d{1,4}$/, min, max);
const optional = (max: number) => z.string().trim().max(max).refine(isCleanText);

export const TripName = z.string().trim().min(3).max(60).refine(isCleanText);

type Rules = Record<string, readonly [z.ZodType, string]>;
type Checked<R extends Rules> = { [K in keyof R]: z.output<R[K][0]> | null };

/** What to store (blank optional fields become null), or which rule each field breaks. */
function check<R extends Rules>(rules: R, form: Record<keyof R, string>, mayBeBlank: (keyof R)[]) {
  const problems: Partial<Record<keyof R, R[keyof R][1]>> = {};
  const values: Partial<Checked<R>> = {};
  for (const key of Object.keys(rules) as (keyof R)[]) {
    const [schema, rule] = rules[key]!;
    const blank = mayBeBlank.includes(key) && form[key].trim() === '';
    const parsed = blank ? null : schema.safeParse(form[key]);
    if (parsed && !parsed.success) problems[key] = rule;
    else values[key] = (parsed?.data ?? null) as Checked<R>[keyof R];
  }
  const ok = Object.keys(problems).length === 0;
  return { problems, values: ok ? (values as Checked<R>) : undefined };
}

const PROFILE = {
  display_name: [Name, 'profile.nameRule'],
  vehicle_label: [optional(40), 'profile.textRule'],
  emergency_contact_name: [optional(60), 'profile.textRule'],
  emergency_contact_phone: [
    z
      .string()
      .trim()
      .regex(/^\+?[0-9 ]{7,15}$/),
    'profile.phoneRule',
  ],
} as const;
export type ProfileForm = Record<keyof typeof PROFILE, string>;
export function profileProblems(form: ProfileForm) {
  const optionalKeys = ['vehicle_label', 'emergency_contact_name', 'emergency_contact_phone'];
  const checked = check(PROFILE, form, optionalKeys as (keyof ProfileForm)[]);
  // the name may not be blank
  const values = checked.values as
    (Omit<Checked<typeof PROFILE>, 'display_name'> & { display_name: string }) | undefined;
  return { problems: checked.problems, values };
}

const TRIP = {
  name: [TripName, 'trip.nameRule'],
  destination_label: [optional(100), 'profile.textRule'],
  behind_km: [numberFrom(/^\d{1,2}$|^\d{1,2}\.\d{1,3}$/, 0.2, 20), 'tripSettings.behindKmRule'],
  behind_seconds: [whole(30, 600), 'tripSettings.behindSecondsRule'],
  signal_lost_seconds: [whole(60, 900), 'tripSettings.lostRule'],
  member_limit: [whole(2, 50), 'tripSettings.limitRule'],
} as const;
export type TripForm = Record<keyof typeof TRIP, string>;
export function tripProblems(form: TripForm) {
  const checked = check(TRIP, form, ['destination_label']);
  // only the label may be blank, so the numbers are numbers here
  const values = checked.values as
    (Omit<Checked<typeof TRIP>, 'behind_km'> & { behind_km: number }) | undefined;
  return { problems: checked.problems, values };
}

export const validateEmail = (value: string): string | null => Email.safeParse(value).data ?? null;
export const validateName = (value: string): string | null => Name.safeParse(value).data ?? null;

// Mirrors supabase/functions/_shared/password.ts.
const COMMON = new Set([
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  '123456789012',
  '1234567890123',
  '12345678901234',
  'qwertyuiopas',
  'qwertyuiop12',
  'qwerty123456',
  'qwertyqwerty',
  'iloveyou1234',
  'letmein123456',
  'admin1234567',
  'welcome12345',
  'changeme1234',
  'sunshine1234',
  'football1234',
  'monkey123456',
  'dragon123456',
  'abc123456789',
  'abcdefghijkl',
]);

export type PasswordProblem = 'short' | 'long' | 'common';

/** UTF-8 length without relying on TextEncoder. */
const byteLength = (value: string) => unescape(encodeURIComponent(value)).length;

export function passwordProblem(password: string): PasswordProblem | null {
  if (password.length < 12) return 'short';
  if (byteLength(password) > 72) return 'long';
  if (/^(.)\1*$/.test(password) || COMMON.has(password.toLowerCase())) return 'common';
  return null;
}

/** Keeps the digits of a typed or pasted code. */
export const cleanCode = (value: string): string => value.replace(/\D/g, '').slice(0, 6);

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return local && domain ? `${local[0]}***@${domain}` : 'your email';
}
