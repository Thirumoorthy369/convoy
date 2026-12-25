import fs from 'node:fs';

import { checkEnv, parseEnv } from '../../scripts/check-env.cjs';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwtWithRole = (role: string) => `${b64({ alg: 'HS256' })}.${b64({ role })}.${'s'.repeat(20)}`;
const GOOD = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: jwtWithRole('anon'),
};

describe('parseEnv', () => {
  it('parses KEY=value lines, ignoring comments, blanks and surrounding quotes', () => {
    expect(parseEnv('# c\n\nA=1\nB="two"\nC = three \n=bad\n')).toEqual({
      A: '1',
      B: 'two',
      C: 'three',
    });
  });
});

describe('checkEnv', () => {
  it('accepts a valid public configuration', () => {
    expect(checkEnv(GOOD)).toEqual([]);
  });

  it('accepts local development hosts over http (emulator, LAN, localhost)', () => {
    for (const host of [
      'http://127.0.0.1:54321',
      'http://10.0.2.2:54321',
      'http://192.168.1.20:54321',
    ]) {
      expect(checkEnv({ ...GOOD, EXPO_PUBLIC_SUPABASE_URL: host })).toEqual([]);
    }
  });

  it('reports missing names without printing values', () => {
    const problems = checkEnv({});
    expect(problems).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL is missing or empty',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY is missing or empty',
    ]);
  });

  it('rejects a service-role JWT or sb_secret key in a public variable and never echoes it', () => {
    const leaked = jwtWithRole('service_role');
    const problems = checkEnv({ ...GOOD, EXPO_PUBLIC_SUPABASE_ANON_KEY: leaked });
    expect(problems.join('\n')).toMatch(/service-role\/secret key/);
    expect(problems.join('\n')).not.toContain(leaked);
    expect(
      checkEnv({ ...GOOD, EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_' + 'x'.repeat(20) }),
    ).not.toEqual([]);
  });

  it('rejects secret-like EXPO_PUBLIC_* names', () => {
    for (const name of [
      'EXPO_PUBLIC_OTP_PEPPER',
      'EXPO_PUBLIC_SMTP_PASS',
      'EXPO_PUBLIC_SERVICE_KEY',
      'EXPO_PUBLIC_API_SECRET',
    ]) {
      expect(checkEnv({ ...GOOD, [name]: 'x' }).length).toBeGreaterThan(0);
    }
    expect(
      checkEnv({ ...GOOD, EXPO_PUBLIC_TURNSTILE_SITE_KEY: 'k', EXPO_PUBLIC_SENTRY_DSN: 'd' }),
    ).toEqual([]);
  });

  it('requires https for non-local Supabase URLs', () => {
    expect(checkEnv({ ...GOOD, EXPO_PUBLIC_SUPABASE_URL: 'http://abcd.supabase.co' })).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL must be https:// (http only for local development hosts)',
    ]);
  });
});

describe('.env.example files', () => {
  it('app .env.example lists only EXPO_PUBLIC_* names, all empty', () => {
    const env = parseEnv(fs.readFileSync('.env.example', 'utf8'));
    expect(Object.keys(env).sort()).toEqual([
      'EXPO_PUBLIC_SENTRY_DSN',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_TURNSTILE_BASE_URL',
      'EXPO_PUBLIC_TURNSTILE_SITE_KEY',
    ]);
    expect(Object.values(env).every((v) => v === '')).toBe(true);
  });

  it('server .env.example lists the documented secret names, all empty, none public', () => {
    const env = parseEnv(fs.readFileSync('supabase/.env.example', 'utf8'));
    expect(Object.keys(env).sort()).toEqual([
      'NOTIFY_WEBHOOK_SECRET',
      'OTP_PEPPER',
      'SMTP_FROM',
      'SMTP_HOST',
      'SMTP_PASS',
      'SMTP_PORT',
      'SMTP_USER',
      'TURNSTILE_SECRET',
    ]);
    expect(Object.values(env).every((v) => v === '')).toBe(true);
    expect(Object.keys(env).some((k) => k.startsWith('EXPO_PUBLIC_'))).toBe(false);
  });
});
