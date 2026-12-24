import { createStore } from '../_shared/supabase_store.ts';
import { handleTripJoin } from './handler.ts';

const deps = { store: createStore() };

Deno.serve((req) => handleTripJoin(req, deps));
