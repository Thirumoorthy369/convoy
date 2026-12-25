// What the handlers need from the database. supabase_store.ts implements it; testing.ts fakes it.
export type JoinResult = {
  outcome: 'joined' | 'already_member' | 'full' | 'invalid' | 'forbidden';
  tripId: string | null;
};

export interface Store {
  /** Verifies the access token with the auth server; null when invalid or expired. */
  getUser(jwt: string): Promise<{ id: string; email: string } | null>;
  rateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; retryAfter: number }>;
  createChallenge(challenge: {
    id: string;
    userId: string;
    purpose: string;
    codeHash: Uint8Array;
    ip: string | null;
    /** Sign-up and reset: what the caller quotes back with the code. Kept across resends. */
    requestId?: string;
  }): Promise<{ retryAfter: number; limited: boolean }>;
  /** Counts a guess atomically and returns the live challenge, or null when there is nothing to guess. */
  registerAttempt(
    userId: string,
    purpose: string,
    /** Required for sign-up and reset codes: the id handed out when a code was first asked for. */
    requestId?: string,
  ): Promise<{ id: string; codeHash: Uint8Array; attempts: number; maxAttempts: number } | null>;
  consume(challengeId: string): Promise<boolean>;
  /** Spends every code still waiting for this user and purpose. */
  retireCodes(userId: string, purpose: string): Promise<void>;
  lock(challengeId: string): Promise<void>;
  markSessionVerified(sessionId: string, userId: string): Promise<void>;
  findUserByEmail(email: string): Promise<{ id: string; confirmed: boolean } | null>;
  createUnconfirmedUser(email: string): Promise<void>;
  /** Grants and applies a password change; with confirm, also confirms the email address. */
  setPassword(userId: string, password: string, confirm: boolean): Promise<void>;
  /** Changes the password of a confirmed account in one database transaction. */
  resetPassword(userId: string, password: string): Promise<void>;
  passwordMatches(userId: string, password: string): Promise<boolean>;
  saveDisplayName(userId: string, name: string): Promise<void>;
  legalVersions(): Promise<{ terms: string; privacy: string }>;
  recordConsents(userId: string, versions: { terms: string; privacy: string }): Promise<void>;
  createResetGrant(userId: string, tokenHash: Uint8Array, ttlSeconds: number): Promise<void>;
  consumeResetGrant(userId: string, tokenHash: Uint8Array): Promise<boolean>;
  /** Signs the user out everywhere and revokes second factors and trusted devices. */
  revokeAccess(userId: string): Promise<void>;
  addTrustedDevice(device: {
    userId: string;
    tokenHash: Uint8Array;
    label: string;
    ttlSeconds: number;
    singleUse: boolean;
  }): Promise<void>;
  redeemTrustedDevice(userId: string, tokenHash: Uint8Array): Promise<boolean>;
  /** Adds the caller to the trip an invite code belongs to; all checks are atomic in the database. */
  redeemInvite(userId: string, sessionId: string, codeHash: Uint8Array): Promise<JoinResult>;
  /** meta must never hold codes, tokens, email addresses or coordinates. */
  audit(
    actor: string | null,
    action: string,
    meta?: Record<string, string | number>,
  ): Promise<void>;
}
