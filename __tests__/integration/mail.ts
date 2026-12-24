// Reads the local mail sink, and calls the Edge Functions.
import { adminClient, ANON_KEY, API_URL } from './helpers';

const MAIL_URL = process.env.IT_MAIL_URL!;

export const call = (fn: string, token: string | null, body?: unknown, method = 'POST') =>
  fetch(`${API_URL}/functions/v1/${fn}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

type Mail = { Subject: string; Text: string; HTML: string };

/** Newest mail to the address with the given subject, waiting for delivery. */
export async function mailFor(address: string, subject = 'Your Convoy verification code') {
  const query = encodeURIComponent(`to:${address} subject:"${subject}"`);
  // up to 25 s: the first email after the functions start can be slow
  for (let i = 0; i < 100; i++) {
    const res = await fetch(`${MAIL_URL}/api/v1/search?query=${query}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages.length) {
      const mail = await fetch(`${MAIL_URL}/api/v1/message/${messages[0]!.ID}`);
      return (await mail.json()) as Mail;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('no email arrived');
}

export const codeIn = (mail: Mail) => /\b[0-9]{6}\b/.exec(mail.Text)![0];

export const errorOf = async (res: Response) =>
  ((await res.json()) as { error: Record<string, unknown> }).error;

/** Every run shares one caller address: clear the local per-IP counters so reruns are repeatable. */
export const clearIpLimits = () => adminClient().from('rate_limits').delete().like('key', '%:ip:%');
