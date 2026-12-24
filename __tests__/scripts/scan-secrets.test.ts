import { scanRepo, scanText } from '../../scripts/scan-secrets.cjs';

// Built from pieces so this test file never contains a real-looking secret literal.
const jwt = [
  'eyJhbGciOiJIUzI1NiJ9',
  'eyJyb2xlIjoiYW5vbiJ9',
  'abcdefghijklmnopqrstuvwxyz123456',
].join('.');
const rules = (path: string, text: string) => scanText(path, text).map((f) => f.rule);

describe('secret scanner', () => {
  it.each([
    ['service_role in app code', 'src/lib/x.ts', "const k = 'service_role';", 'service-role'],
    ['service role env name', 'app/a.tsx', 'process.env.SUPABASE_SERVICE_ROLE_KEY', 'service-role'],
    ['jwt token', 'src/a.ts', `const t = "${jwt}";`, 'jwt'],
    ['supabase secret key', 'src/a.ts', `x = sb_secret_${'a'.repeat(24)}`, 'supabase-secret-key'],
    ['private key block', 'x.txt', '-----BEGIN PRIVATE KEY-----', 'private-key'],
    ['aws key', 'src/a.ts', `const a = 'AKIA${'B'.repeat(16)}'`, 'aws-access-key'],
    ['github token', 'src/a.ts', `t=ghp_${'c'.repeat(36)}`, 'github-token'],
    ['sentry dsn', 'src/a.ts', `https://${'a'.repeat(32)}@o123.ingest.sentry.io/456`, 'sentry-dsn'],
    ['hardcoded password', 'src/a.ts', "const password = 'hunter2hunter2';", 'assigned-secret'],
  ])('flags %s', (_name, path, text, rule) => {
    expect(rules(path, text)).toContain(rule);
  });

  it('does not echo the secret value in findings', () => {
    const [f] = scanText('src/a.ts', `const t = "${jwt}";`);
    expect(JSON.stringify(f)).not.toContain('eyJ');
  });

  it('allows service-role handling only on the server side', () => {
    const text = "Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')";
    expect(rules('supabase/functions/otp-send/index.ts', text)).toEqual([]);
    expect(rules('src/lib/supabase.ts', text)).toContain('service-role');
  });

  it('ignores documentation and clean code', () => {
    expect(rules('docs/09.md', 'service_role is forbidden')).toEqual([]);
    expect(rules('src/a.ts', "const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';")).toEqual(
      [],
    );
    expect(rules('src/a.ts', "const password = process.env.X ?? '';")).toEqual([]);
    expect(rules('supabase/config.toml', 'secret = "env(SOME_PROVIDER_SECRET)"')).toEqual([]);
  });

  it('finds nothing in the repository as committed + working tree', () => {
    expect(scanRepo()).toEqual([]);
  });
});
