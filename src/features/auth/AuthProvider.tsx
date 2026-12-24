import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { hasCurrentConsent } from './api';
import { twofaFrom, type GuardState } from './guard';

import { publicEnv } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';

type AuthContextValue = GuardState & {
  userId: string | null;
  email: string | null;
  /** Holds the route guard while a multi-step sign-in runs. */
  runExclusive: <T>(work: () => Promise<T>) => Promise<T>;
  recheckConsent: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // undefined = still reading the stored session
  const [session, setSession] = useState<Session | null | undefined>(publicEnv ? undefined : null);
  const [busyCount, setBusyCount] = useState(0);
  const [consent, setConsent] = useState<{ userId: string; ok: boolean } | null>(null);
  const [consentCheck, setConsentCheck] = useState(0);

  useEffect(() => {
    if (!publicEnv) return;
    const auth = getSupabase().auth;
    void auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  const twofa = twofaFrom(session?.access_token);

  useEffect(() => {
    if (!userId || !twofa) return;
    let active = true;
    // If the check itself fails (offline), do not lock the user out; data access is enforced by RLS.
    void hasCurrentConsent()
      .catch(() => true)
      .then((ok) => {
        if (active) setConsent({ userId, ok });
      });
    return () => {
      active = false;
    };
  }, [userId, twofa, consentCheck]);

  const runExclusive = useCallback(async <T,>(work: () => Promise<T>) => {
    setBusyCount((n) => n + 1);
    try {
      return await work();
    } finally {
      setBusyCount((n) => n - 1);
    }
  }, []);
  const recheckConsent = useCallback(() => {
    setConsent(null);
    setConsentCheck((n) => n + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready: session !== undefined,
      busy: busyCount > 0,
      signedIn: Boolean(session),
      twofa,
      consentOk: consent && consent.userId === userId ? consent.ok : null,
      userId,
      email: session?.user.email ?? null,
      runExclusive,
      recheckConsent,
    }),
    [session, busyCount, twofa, consent, userId, runExclusive, recheckConsent],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
