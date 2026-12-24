import { createMailer } from '../_shared/mailer.ts';
import { defer } from '../_shared/runtime.ts';
import { createStore, requireEnv } from '../_shared/supabase_store.ts';
import { handleOtpSend } from './handler.ts';

const deps = {
  store: createStore(),
  mailer: createMailer((name) => Deno.env.get(name)),
  pepper: requireEnv('OTP_PEPPER'),
  defer,
};

Deno.serve((req) => handleOtpSend(req, deps));
