// Store backed by Supabase with the service role. Server side only: the key is injected by the
// platform and never returned or logged. Every call is parameterised (RPC / query builder).
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { fromPgHex, toPgHex } from './otp.ts';
import type { Store } from './store.ts';

export function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing environment variable ${name}`);
  return value;
}

function must<T>(result: { data: T; error: unknown }, operation: string): T {
  if (result.error) throw new Error(`db_${operation}_failed`);
  return result.data;
}

export function createStore(): Store {
  const db = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }),
    },
  });

  return {
    async getUser(jwt) {
      const { data, error } = await db.auth.getUser(jwt);
      return error || !data.user?.email ? null : { id: data.user.id, email: data.user.email };
    },
    async rateLimit(key, limit, windowSeconds) {
      const rows = must(
        await db.rpc('rate_limit_hit', {
          p_key: key,
          p_limit: limit,
          p_window_seconds: windowSeconds,
        }),
        'rate_limit',
      );
      return { allowed: rows[0].allowed, retryAfter: rows[0].retry_after };
    },
    async createChallenge(c) {
      const rows = must(
        await db.rpc('otp_create_challenge', {
          p_id: c.id,
          p_user: c.userId,
          p_purpose: c.purpose,
          p_code_hash: toPgHex(c.codeHash),
          p_ip: c.ip,
          p_request: c.requestId ?? null,
        }),
        'create_challenge',
      );
      return { retryAfter: rows[0].retry_after, limited: rows[0].limited };
    },
    async registerAttempt(userId, purpose, requestId) {
      const rows = must(
        await db.rpc('otp_register_attempt', {
          p_user: userId,
          p_purpose: purpose,
          p_request: requestId ?? null,
        }),
        'register_attempt',
      );
      const row = rows[0];
      return row
        ? {
          id: row.challenge_id,
          codeHash: fromPgHex(row.code_hash),
          attempts: row.attempts,
          maxAttempts: row.max_attempts,
        }
        : null;
    },
    async consume(challengeId) {
      return must(await db.rpc('otp_consume', { p_id: challengeId }), 'consume') === true;
    },
    async retireCodes(userId, purpose) {
      must(await db.rpc('otp_retire', { p_user: userId, p_purpose: purpose }), 'retire');
    },
    async lock(challengeId) {
      must(await db.rpc('otp_lock', { p_id: challengeId }), 'lock');
    },
    async markSessionVerified(sessionId, userId) {
      must(
        await db.from('session_2fa').upsert(
          { session_id: sessionId, user_id: userId },
          { onConflict: 'session_id', ignoreDuplicates: true },
        ),
        'mark_verified',
      );
    },
    async findUserByEmail(email) {
      const rows = must(await db.rpc('auth_user_by_email', { p_email: email }), 'find_user');
      return rows[0] ? { id: rows[0].id, confirmed: rows[0].confirmed } : null;
    },
    async createUnconfirmedUser(email) {
      // A random password nobody knows; the owner sets theirs when they enter the emailed code.
      const { error } = await db.auth.admin.createUser({
        email,
        password: crypto.randomUUID() + crypto.randomUUID(),
        email_confirm: false,
      });
      if (error && error.code !== 'email_exists') throw new Error('db_create_user_failed');
    },
    async setPassword(userId, password, confirm) {
      must(
        await db.from('password_change_grants').upsert({
          user_id: userId,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        }),
        'password_grant',
      );
      const { error } = await db.auth.admin.updateUserById(
        userId,
        confirm ? { password, email_confirm: true } : { password },
      );
      if (error) throw new Error('db_set_password_failed');
    },
    async resetPassword(userId, password) {
      must(
        await db.rpc('apply_password_reset', { p_user: userId, p_password: password }),
        'apply_reset',
      );
    },
    async passwordMatches(userId, password) {
      return must(
        await db.rpc('password_matches', { p_user: userId, p_password: password }),
        'password_matches',
      ) === true;
    },
    async saveDisplayName(userId, name) {
      must(await db.from('profiles').update({ display_name: name }).eq('id', userId), 'save_name');
    },
    async legalVersions() {
      const rows = must(
        await db.from('app_config').select('value').eq('key', 'legal_versions'),
        'legal_versions',
      );
      return rows![0].value as { terms: string; privacy: string };
    },
    async recordConsents(userId, versions) {
      must(
        await db.from('consents').upsert(
          [
            { user_id: userId, doc: 'terms', version: versions.terms },
            { user_id: userId, doc: 'privacy', version: versions.privacy },
          ],
          { onConflict: 'user_id,doc,version', ignoreDuplicates: true },
        ),
        'record_consents',
      );
    },
    async createResetGrant(userId, tokenHash, ttlSeconds) {
      must(
        await db.from('reset_grants').upsert({
          user_id: userId,
          token_hash: toPgHex(tokenHash),
          expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
        }),
        'reset_grant',
      );
    },
    async consumeResetGrant(userId, tokenHash) {
      return must(
        await db.rpc('consume_reset_grant', { p_user: userId, p_hash: toPgHex(tokenHash) }),
        'consume_reset_grant',
      ) === true;
    },
    async revokeAccess(userId) {
      must(await db.rpc('revoke_user_access', { p_user: userId }), 'revoke_access');
    },
    async addTrustedDevice(d) {
      must(
        await db.from('trusted_devices').insert({
          user_id: d.userId,
          token_hash: toPgHex(d.tokenHash),
          label: d.label,
          single_use: d.singleUse,
          expires_at: new Date(Date.now() + d.ttlSeconds * 1000).toISOString(),
        }),
        'add_device',
      );
    },
    async redeemTrustedDevice(userId, tokenHash) {
      return must(
        await db.rpc('redeem_trusted_device', { p_user: userId, p_hash: toPgHex(tokenHash) }),
        'redeem_device',
      ) === true;
    },
    async redeemInvite(userId, sessionId, codeHash) {
      const rows = must(
        await db.rpc('redeem_invite', {
          p_user: userId,
          p_session: sessionId,
          p_code_hash: toPgHex(codeHash),
        }),
        'redeem_invite',
      );
      return { outcome: rows[0].outcome, tripId: rows[0].trip_id };
    },
    async audit(actor, action, meta = {}) {
      must(await db.from('audit_log').insert({ actor, action, meta }), 'audit');
    },
  };
}
