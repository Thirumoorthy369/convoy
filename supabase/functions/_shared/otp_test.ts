import { assert, assertEquals, assertNotEquals } from 'jsr:@std/assert@1.0.13';
import { fromPgHex, hmacSha256, randomCode, safeEqual, toPgHex } from './otp.ts';

Deno.test('hmacSha256 matches the RFC 4231 test case 2', async () => {
  const mac = await hmacSha256('Jefe', 'what do ya want for nothing?');
  assertEquals(
    toPgHex(mac),
    '\\x5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
  );
});

Deno.test('pg hex round-trips', () => {
  const bytes = new Uint8Array([0, 1, 15, 16, 255]);
  assertEquals(toPgHex(bytes), '\\x00010f10ff');
  assertEquals(fromPgHex('\\x00010f10ff'), bytes);
});

Deno.test('randomCode is always six digits, including leading zeros', () => {
  for (let i = 0; i < 2000; i++) assert(/^[0-9]{6}$/.test(randomCode()));
});

Deno.test('randomCode rejects values in the biased tail and keeps zero padding', () => {
  const queue = [4_294_000_000, 4_294_967_295, 42];
  const code = randomCode((buf) => {
    buf[0] = queue.shift()!;
  });
  assertEquals(code, '000042');
  assertEquals(queue.length, 0);
});

Deno.test('randomCode spreads over the whole range (VAPT-20 smoke check)', () => {
  const buckets = new Array(10).fill(0);
  const n = 20000;
  for (let i = 0; i < n; i++) buckets[Number(randomCode()[0])]++;
  for (const count of buckets) assert(Math.abs(count - n / 10) < n / 10 / 4, `skewed: ${buckets}`);
  assertNotEquals(randomCode() + randomCode(), randomCode() + randomCode());
});

Deno.test('safeEqual compares content and length', () => {
  const a = new Uint8Array([1, 2, 3]);
  assert(safeEqual(a, new Uint8Array([1, 2, 3])));
  assert(!safeEqual(a, new Uint8Array([1, 2, 4])));
  assert(!safeEqual(a, new Uint8Array([1, 2])));
});
