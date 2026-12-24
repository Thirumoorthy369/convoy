import fs from 'node:fs';

// Static checks of the local Supabase project. Applying the migrations is proven by pgTAP (P0-10).
function readToml(path: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = { '': {} };
  let section = '';
  for (const raw of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header?.[1]) {
      section = header[1];
      out[section] ??= {};
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0) out[section]![line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

describe('supabase/config.toml (docs/01 §7, 02 §3.1, 08 §7)', () => {
  const toml = readToml('supabase/config.toml');
  const auth = toml['auth']!;

  it('uses 15-minute access tokens with refresh rotation', () => {
    expect(auth['jwt_expiry']).toBe('900');
    expect(auth['enable_refresh_token_rotation']).toBe('true');
  });

  it('requires 12+ character passwords with no composition rules', () => {
    expect(auth['minimum_password_length']).toBe('12');
    expect(auth['password_requirements']).toBe('""');
  });

  it('requires email confirmation and secure password/email changes', () => {
    const email = toml['auth.email']!;
    expect(email['enable_confirmations']).toBe('true');
    expect(email['double_confirm_changes']).toBe('true');
    expect(email['secure_password_change']).toBe('true');
    expect(email['otp_length']).toBe('6');
  });

  it('keeps anonymous sign-ins off and redirects limited to the app scheme', () => {
    expect(auth['enable_anonymous_sign_ins']).toBe('false');
    expect(auth['site_url']).toBe('"convoy://auth/callback"');
    expect(auth['additional_redirect_urls']).toBe('["convoy://auth/callback"]');
  });

  it('lets only server code create accounts (sign-up goes through emailed codes)', () => {
    expect(auth['enable_signup']).toBe('false');
  });

  it('enables the access token hook that adds the twofa claim', () => {
    const hook = toml['auth.hook.custom_access_token']!;
    expect(hook['enabled']).toBe('true');
    expect(hook['uri']).toBe('"pg-functions://postgres/public/custom_access_token_hook"');
  });

  it('sets the documented session limits and the lockout hook', () => {
    expect(toml['auth.sessions']).toMatchObject({
      timebox: '"720h"',
      inactivity_timeout: '"336h"',
    });
    expect(toml['auth.hook.password_verification_attempt']?.['enabled']).toBe('true');
  });

  it('enables the local mail sink so OTP emails can be read in development', () => {
    expect(toml['local_smtp']?.['enabled']).toBe('true');
  });
});

describe('baseline migration', () => {
  const dir = 'supabase/migrations';

  it('exists and enables the four documented extensions (docs/06 §1)', () => {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql'));
    // The extensions migration must be the first one applied.
    expect(files[0]).toMatch(/^\d{14}_extensions\.sql$/);
    const sql = fs.readFileSync(`${dir}/${files[0]}`, 'utf8');
    for (const ext of ['postgis', 'pgcrypto', 'pg_cron', 'pg_net']) {
      expect(sql.toLowerCase()).toContain(`create extension if not exists ${ext} `);
    }
  });

  it('ships a seed file (synthetic data only, docs/07 §16)', () => {
    expect(fs.existsSync('supabase/seed.sql')).toBe(true);
  });
});
