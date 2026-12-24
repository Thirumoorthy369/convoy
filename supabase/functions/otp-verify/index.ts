import { breachCheckFromEnv } from '../_shared/runtime.ts';
import { createStore, requireEnv } from '../_shared/supabase_store.ts';
import { handleOtpVerify } from './handler.ts';

const deps = {
  store: createStore(),
  pepper: requireEnv('OTP_PEPPER'),
  breached: breachCheckFromEnv(),
};

Deno.serve((req) => handleOtpVerify(req, deps));
