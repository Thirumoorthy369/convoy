import { createMailer } from '../_shared/mailer.ts';
import { breachCheckFromEnv, defer } from '../_shared/runtime.ts';
import { createStore } from '../_shared/supabase_store.ts';
import { handlePasswordReset } from './handler.ts';

const deps = {
  store: createStore(),
  mailer: createMailer((name) => Deno.env.get(name)),
  breached: breachCheckFromEnv(),
  defer,
};

Deno.serve((req) => handlePasswordReset(req, deps));
