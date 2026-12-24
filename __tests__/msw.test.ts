import { http, HttpResponse } from 'msw';

import { server } from '../src/test/server';

describe('MSW harness', () => {
  it('intercepts fetch calls and returns the mocked response', async () => {
    server.use(http.get('https://api.test/ping', () => HttpResponse.json({ ok: true })));
    const res = await fetch('https://api.test/ping');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('fails the test on unhandled requests (no accidental network)', async () => {
    await expect(fetch('https://unmocked.test/x')).rejects.toBeDefined();
  });
});
