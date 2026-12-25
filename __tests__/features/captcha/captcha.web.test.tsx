// The web build has no web view: Turnstile's own script draws into the page.
import { act, render } from '@testing-library/react-native';

import { CaptchaWidget } from '@/features/captcha/Captcha.web';

type Options = { sitekey: string; callback: (t: string) => void; 'expired-callback': () => void };

const globals = globalThis as unknown as { document?: unknown; turnstile?: unknown };

afterEach(() => {
  delete globals.document;
  delete globals.turnstile;
});

const widget = (onToken: (t: string | null) => void) => (
  <CaptchaWidget siteKey="key" baseUrl="x" theme="light" label="Check" onToken={onToken} />
);

it('loads the script once, reports tokens and expiry, and cleans up', async () => {
  const script: { onload?: () => void; onerror?: () => void; src?: string } = {};
  const appended: unknown[] = [];
  globals.document = {
    createElement: () => script,
    head: { appendChild: (node: unknown) => appended.push(node) },
  };
  const onToken = jest.fn();
  const view = await render(widget(onToken));
  let options!: Options;
  const remove = jest.fn();
  globals.turnstile = {
    render: (_host: unknown, o: Options) => {
      options = o;
      return 'id';
    },
    remove,
  };
  await act(async () => script.onload!());
  expect(script.src).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js');
  expect(appended).toHaveLength(1);
  expect(options.sitekey).toBe('key');
  options.callback('tok');
  options['expired-callback']();
  expect(onToken.mock.calls).toEqual([['tok'], [null]]);
  await view.unmount();
  expect(remove).toHaveBeenCalledWith('id');
});

it('reports no token when the script cannot load, and tries again next time', async () => {
  const scripts: { onerror?: () => void; remove: () => void }[] = [];
  globals.document = {
    createElement: () => {
      const script = { remove: jest.fn() };
      scripts.push(script);
      return script;
    },
    head: { appendChild: jest.fn() },
  };
  const onToken = jest.fn();
  const first = await render(widget(onToken));
  await act(async () => scripts[0]!.onerror!());
  expect(onToken.mock.calls).toEqual([[null]]);
  expect(scripts[0]!.remove).toHaveBeenCalled();
  await first.unmount();
  await render(widget(onToken));
  expect(scripts).toHaveLength(2);
});
