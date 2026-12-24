import { createStore } from '../_shared/supabase_store.ts';
import { handleTrustedDevice } from './handler.ts';

const deps = { store: createStore() };

Deno.serve((req) => handleTrustedDevice(req, deps));
