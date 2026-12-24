import { readEnv } from '@/lib/env';
import {
  cleanCode,
  maskEmail,
  passwordProblem,
  validateEmail,
  validateName,
} from '@/lib/validators';

describe('validators (docs/01 §7, EDGE-31/32)', () => {
  it('normalises and checks emails', () => {
    expect(validateEmail('  Ravi+ride@Example.COM ')).toBe('ravi+ride@example.com');
    for (const bad of ['', 'ravi', 'a@b', `${'x'.repeat(260)}@example.com`])
      expect(validateEmail(bad)).toBeNull();
  });

  it('applies the server password rules on the device too', () => {
    expect(passwordProblem('short-pw-11')).toBe('short');
    expect(passwordProblem('é'.repeat(40))).toBe('long');
    expect(passwordProblem('aaaaaaaaaaaa')).toBe('common');
    expect(passwordProblem('Password1234')).toBe('common');
    expect(passwordProblem('correct horse battery')).toBeNull();
  });

  it('accepts display names of 2 to 40 characters after trimming', () => {
    expect(validateName('  Ravi ')).toBe('Ravi');
    expect(validateName('x')).toBeNull();
    expect(validateName('z'.repeat(41))).toBeNull();
  });

  it('cleans pasted codes and masks emails', () => {
    expect(cleanCode(' 48-1 902x7')).toBe('481902');
    expect(maskEmail('ravi@example.com')).toBe('r***@example.com');
    expect(maskEmail('junk')).toBe('your email');
  });
});

describe('readEnv', () => {
  it('returns the public settings when both are present and valid', () => {
    expect(readEnv('http://192.168.1.5:54321', 'k'.repeat(40))).toEqual({
      url: 'http://192.168.1.5:54321',
      anonKey: 'k'.repeat(40),
    });
  });

  it('returns null when missing or malformed', () => {
    expect(readEnv(undefined, 'k'.repeat(40))).toBeNull();
    expect(readEnv('not a url', 'k'.repeat(40))).toBeNull();
    expect(readEnv('https://x.supabase.co', '')).toBeNull();
  });
});
