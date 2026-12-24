// OTP email (docs/02 §3.1, AUTH-24): plain text + HTML, no links, request details, anti-phishing line.
export type Purpose = 'signup' | 'login' | 'reset' | 'delete' | 'email_change' | 'export';

const ACTION: Record<Purpose, string> = {
  signup: 'confirm your new account',
  login: 'finish signing in',
  reset: 'reset your password',
  delete: 'delete your account',
  email_change: 'change your email address',
  export: 'export your data',
};

/** Network part only; anything that is not clearly an IP address is reported as unknown. */
export function maskIp(ip: string | undefined | null): string {
  if (!ip) return 'unknown';
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return ip.replace(/\.\d+$/, '.x');
  if (/^[0-9a-fA-F:]+$/.test(ip) && ip.includes(':')) {
    return `${ip.split(':').slice(0, 3).join(':')}::x`;
  }
  return 'unknown';
}

// The user agent is attacker-controlled: one line, no URL-like text, short.
/** A fixed label: the header is the caller's own text and must never reach someone's inbox. */
const DEVICES: [RegExp, string][] = [
  [/iPhone|iPad|\biOS\b|Darwin/i, 'an iPhone or iPad'],
  [/Android|okhttp/i, 'an Android device'],
  [/Mozilla/i, 'a web browser'],
];
const deviceName = (ua: string | null | undefined) =>
  DEVICES.find(([pattern]) => pattern.test(ua ?? ''))?.[1] ?? 'an unknown device';
const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function renderOtpEmail(input: {
  code: string;
  purpose: Purpose;
  sentAt: Date;
  userAgent?: string | null;
  ip?: string | null;
}): { subject: string; text: string; html: string } {
  const lines = [
    `Use this code to ${ACTION[input.purpose]}:`,
    input.code,
    'It expires in 10 minutes and works once.',
    'Never share it. Convoy staff will never ask for it.',
    `Requested ${input.sentAt.toISOString().slice(0, 16).replace('T', ' ')} UTC from ${
      deviceName(input.userAgent)
    } (network ${maskIp(input.ip)}).`,
    'Not you? Ignore this email and change your password.',
  ];
  const html = lines
    .map((
      l,
      i,
    ) => (i === 1
      ? `<p style="font-size:28px;letter-spacing:6px"><strong>${escapeHtml(l)}</strong></p>`
      : `<p>${escapeHtml(l)}</p>`)
    )
    .join('');
  return {
    subject: 'Your Convoy verification code',
    text: lines.join('\n\n'),
    html: `<!doctype html><html><body style="font-family:sans-serif">${html}</body></html>`,
  };
}

const NOTICES = {
  already_registered: {
    subject: 'Someone tried to sign up with your email',
    lines: [
      'Someone tried to create a Convoy account with this email address, which already has one.',
      'If it was you, sign in instead, or use "Forgot password".',
      'If it was not you, you can ignore this email. Nothing has changed.',
    ],
  },
  password_changed: {
    subject: 'Your Convoy password was changed',
    lines: [
      'Your password was just changed and you were signed out on all devices.',
      'If this was not you, reset your password now and secure your email account.',
    ],
  },
};

/** Account notices: no codes and no links. */
export function renderNoticeEmail(
  kind: keyof typeof NOTICES,
  request: { sentAt: Date; userAgent?: string | null; ip?: string | null },
): { subject: string; text: string; html: string } {
  const lines = [
    ...NOTICES[kind].lines,
    `Time: ${request.sentAt.toISOString().slice(0, 16).replace('T', ' ')} UTC, device: ${
      deviceName(request.userAgent)
    } (network ${maskIp(request.ip)}).`,
  ];
  const html = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
  return {
    subject: NOTICES[kind].subject,
    text: lines.join('\n\n'),
    html: `<!doctype html><html><body style="font-family:sans-serif">${html}</body></html>`,
  };
}
