import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';

export const API_URL = process.env.IT_API_URL!;
export const ANON_KEY = process.env.IT_ANON_KEY!;
const ADMIN_KEY = process.env.IT_SERVICE_KEY!;

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const adminClient = (): SupabaseClient => createClient(API_URL, ADMIN_KEY, options);
export const anonClient = (): SupabaseClient => createClient(API_URL, ANON_KEY, options);

/** Synthetic, throwaway credentials (docs/07 §16). */
export const newCredentials = () => ({
  email: `it-${randomBytes(8).toString('hex')}@test.invalid`,
  password: randomBytes(18).toString('base64url'),
});

export async function createConfirmedUser() {
  const credentials = newCredentials();
  const { data, error } = await adminClient().auth.admin.createUser({
    ...credentials,
    email_confirm: true,
  });
  if (error) throw error;
  return { id: data.user.id, ...credentials };
}

export async function signedIn(user: { email: string; password: string }) {
  const client = anonClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw error;
  return { client, token: data.session.access_token };
}

export const claimsOf = (token: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'));
