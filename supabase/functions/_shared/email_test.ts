import { assert, assertEquals, assertStringIncludes, assertThrows } from 'jsr:@std/assert@1.0.13';
import { maskIp, renderOtpEmail } from './email.ts';
import { smtpOptions } from './mailer.ts';

const base = {
  code: '012345',
  purpose: 'login' as const,
  sentAt: new Date('2026-12-24T10:00:00Z'),
  userAgent: 'Convoy/1.0 (Android 15)',
  ip: '203.0.113.77',
};

Deno.test('OTP email carries code, expiry, anti-phishing line and request details (AUTH-24)', () => {
  const mail = renderOtpEmail(base);
  assertEquals(mail.subject, 'Your Convoy verification code');
  for (const body of [mail.text, mail.html]) {
    assertStringIncludes(body, '012345');
    assertStringIncludes(body, '10 minutes');
    assertStringIncludes(body, 'Convoy staff will never ask');
    assertStringIncludes(body, 'Not you?');
    assertStringIncludes(body, '203.0.113.x');
    assertStringIncludes(body, 'an Android device');
    assert(!body.includes('203.0.113.77'), 'full IP must not be included');
  }
});

Deno.test('OTP email has no links, so nothing can carry the code', () => {
  const mail = renderOtpEmail(base);
  for (const body of [mail.text, mail.html]) assert(!/https?:|href=/i.test(body));
});

Deno.test('subject never contains the code (lock-screen previews)', () => {
  assert(!renderOtpEmail(base).subject.includes('012345'));
});

Deno.test('attacker-controlled user agent is escaped, defanged and truncated (VAPT-14)', () => {
  const mail = renderOtpEmail({
    ...base,
    userAgent: '<a href="https://evil.example">click</a>\r\nBcc: x@evil.example ' + 'z'.repeat(500),
  });
  assert(!mail.html.includes('<a '));
  assert(!/https?:/i.test(mail.html + mail.text));
  assert(!mail.text.includes('\r\nBcc'));
  assert(mail.html.length < 2000);
});

Deno.test('maskIp hides the host part and tolerates junk', () => {
  assertEquals(maskIp('198.51.100.4'), '198.51.100.x');
  assertEquals(maskIp('2001:db8:85a3:8d3:1319:8a2e:370:7348'), '2001:db8:85a3::x');
  assertEquals(maskIp('<script>'), 'unknown');
  assertEquals(maskIp(undefined), 'unknown');
});

const env = (values: Record<string, string>) => (name: string) => values[name];
const smtp = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '465',
  SMTP_USER: 'u',
  SMTP_PASS: 'p',
  SMTP_FROM: 'Convoy <no-reply@example.com>',
};

Deno.test('smtpOptions: port 465 uses implicit TLS with auth', () => {
  const o = smtpOptions(env(smtp));
  assertEquals(o.transport.secure, true);
  assertEquals(o.transport.auth, { user: 'u', pass: 'p' });
});

Deno.test('smtpOptions: other ports must upgrade with STARTTLS', () => {
  const o = smtpOptions(env({ ...smtp, SMTP_PORT: '587' }));
  assertEquals(o.transport.secure, false);
  assertEquals(o.transport.requireTLS, true);
});

Deno.test('smtpOptions: plaintext is allowed only for the local mail sink', () => {
  const local = smtpOptions(
    env({
      SMTP_HOST: 'supabase_inbucket_First-Mob-app',
      SMTP_PORT: '1025',
      SMTP_FROM: 'a@b.invalid',
      SMTP_INSECURE_LOCAL: 'true',
    }),
  );
  assertEquals(local.transport.requireTLS, false);
  assertEquals(local.transport.auth, undefined);
  const remote = smtpOptions(env({ ...smtp, SMTP_PORT: '587', SMTP_INSECURE_LOCAL: 'true' }));
  assertEquals(remote.transport.requireTLS, true);
});

Deno.test('smtpOptions: missing settings throw without echoing secrets', () => {
  const err = assertThrows(() => smtpOptions(env({ SMTP_PASS: 'topsecretvalue' })));
  assert(!String(err).includes('topsecretvalue'));
});

Deno.test('the User-Agent is never repeated in mail, so nobody can write their own text into it', () => {
  const mail = renderOtpEmail({ ...base, userAgent: 'Account locked. Verify at www.evil.example' });
  for (const body of [mail.text, mail.html]) {
    assert(!/evil|locked/i.test(body));
    assertStringIncludes(body, 'an unknown device');
  }
});
