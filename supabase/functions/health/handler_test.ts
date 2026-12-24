import { assertEquals } from 'jsr:@std/assert@1.0.13';
import { FakeStore } from '../_shared/testing.ts';
import { handleHealth } from './handler.ts';

const get = () =>
  new Request('http://local/health', { headers: { 'cf-connecting-ip': '203.0.113.9' } });

Deno.test('health answers 200 with no data, 405 for other methods', async () => {
  const store = new FakeStore();
  const res = await handleHealth(get(), { store });
  assertEquals([res.status, await res.json()], [200, { ok: true }]);
  assertEquals(
    (await handleHealth(new Request('http://local/health', { method: 'POST' }), { store })).status,
    405,
  );
});

Deno.test('health is limited to 60 per minute per IP, and answers 503 if the limiter fails', async () => {
  const store = new FakeStore();
  for (let i = 0; i < 60; i++) assertEquals((await handleHealth(get(), { store })).status, 200);
  assertEquals((await handleHealth(get(), { store })).status, 429);
  store.rateLimit = () => Promise.reject(new Error('db down'));
  assertEquals((await handleHealth(get(), { store })).status, 503);
});
