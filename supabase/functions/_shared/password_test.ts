import { assertEquals } from 'jsr:@std/assert@1.0.13';
import { hibpBreachCheck, passwordProblem } from './password.ts';

Deno.test('AUTH-03: length (12 chars .. 72 bytes) and obvious passwords are rejected', () => {
  assertEquals(passwordProblem('short-pw-11'), 'short');
  assertEquals(passwordProblem('a'.repeat(73)), 'long');
  assertEquals(passwordProblem('é'.repeat(40)), 'long'); // bcrypt counts bytes
  for (
    const weak of ['aaaaaaaaaaaa', 'password1234', 'Password1234', '123456789012', 'qwertyuiopas']
  ) {
    assertEquals(passwordProblem(weak), 'common', weak);
  }
  assertEquals(passwordProblem('correct horse battery'), null);
});

Deno.test('breach check sends only the first 5 characters of the SHA-1 and matches the suffix', async () => {
  // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
  const urls: string[] = [];
  const check = hibpBreachCheck((url) => {
    urls.push(String(url));
    return Promise.resolve(
      new Response(
        '0000000000000000000000000000000000A:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9\r\n',
      ),
    );
  });
  assertEquals(await check('password'), true);
  assertEquals(await check('something else entirely'), false);
  assertEquals(urls[0], 'https://api.pwnedpasswords.com/range/5BAA6');
});

Deno.test('padding entries with count 0 are not breaches, and an outage does not block sign-up', async () => {
  const padded = hibpBreachCheck(() =>
    Promise.resolve(new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:0\r\n'))
  );
  assertEquals(await padded('password'), false);
  const down = hibpBreachCheck(() => Promise.reject(new Error('offline')));
  assertEquals(await down('password'), false);
  const failing = hibpBreachCheck(() => Promise.resolve(new Response('nope', { status: 503 })));
  assertEquals(await failing('password'), false);
});
