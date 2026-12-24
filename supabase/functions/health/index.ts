import { createStore } from '../_shared/supabase_store.ts';
import { handleHealth } from './handler.ts';

const deps = { store: createStore() };

Deno.serve((req) => handleHealth(req, deps));
