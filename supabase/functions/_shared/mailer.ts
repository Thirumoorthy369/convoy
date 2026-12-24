// SMTP delivery (docs/02 §11, 09 §8.2). Port 465 uses implicit TLS; other ports must upgrade with
// STARTTLS. Plaintext is possible only for the local development mail sink.
import nodemailer from 'npm:nodemailer@10.6.2';

export type Mail = { to: string; subject: string; text: string; html: string };
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

const LOCAL_SINK = /^(localhost|127\.0\.0\.1|mailpit|inbucket|supabase_inbucket_[\w-]+)$/;

export function smtpOptions(env: (name: string) => string | undefined) {
  const host = env('SMTP_HOST');
  const port = Number(env('SMTP_PORT'));
  const from = env('SMTP_FROM');
  if (!host || !Number.isInteger(port) || port <= 0 || !from) {
    throw new Error('SMTP_HOST, SMTP_PORT and SMTP_FROM are required');
  }
  const user = env('SMTP_USER');
  const pass = env('SMTP_PASS');
  const plaintextOk = env('SMTP_INSECURE_LOCAL') === 'true' && LOCAL_SINK.test(host);
  return {
    from,
    transport: {
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465 && !plaintextOk,
      ignoreTLS: plaintextOk,
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
  };
}

export function createMailer(env: (name: string) => string | undefined): Mailer {
  return {
    async send(mail: Mail) {
      const { from, transport } = smtpOptions(env);
      await nodemailer.createTransport(transport).sendMail({ from, ...mail });
    },
  };
}
