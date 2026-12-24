// Server state for trips. The cache belongs to one account: it is emptied when the account changes.
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { listInvites, listMembers, listTrips } from './api';
import { tripErrorText } from './errors';

import type { Failure, Result } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthProvider';

function ClearOnAccountChange() {
  const { userId } = useAuth();
  const client = useQueryClient();
  useEffect(() => () => client.clear(), [userId, client]);
  return null;
}

export function TripsProvider({ children }: { children: React.ReactNode }) {
  // Failures show at once with a retry button rather than being retried silently.
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ClearOnAccountChange />
      {children}
    </QueryClientProvider>
  );
}

export function useServer<T>(key: unknown[], load: () => Promise<Result<T>>) {
  const { userId } = useAuth();
  const query = useQuery<T, Failure>({
    queryKey: [userId, ...key],
    // nobody to ask for until someone is signed in
    enabled: userId !== null,
    queryFn: async () => {
      const result = await load();
      if (!result.ok) throw result;
      return result.data;
    },
  });
  const { refetch } = query;
  // others change trips too: look again whenever the screen comes back
  useFocusEffect(
    useCallback(() => {
      if (userId) void refetch({ cancelRefetch: false });
    }, [refetch, userId]),
  );
  return {
    data: query.data,
    error: query.error ? tripErrorText(query.error) : null,
    retry: () => void refetch(),
  };
}

export const useTrips = () => useServer(['trips'], listTrips);
export const useMembers = (trip: string) => useServer(['members', trip], () => listMembers(trip));
export const useInvites = (trip: string) => useServer(['invites', trip], () => listInvites(trip));

/** One change at a time: busy flag, message on refusal, fresh data afterwards. */
export function useTripAction() {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(work: () => Promise<Result<T>>, done?: (data: T) => void) => {
      setBusy(true);
      setError(null);
      const result = await work();
      setBusy(false);
      // a refusal usually means this screen is out of date, so look again either way
      if (!result.ok) setError(tripErrorText(result));
      // move first, so the screen being left never flashes its "gone" state
      else done?.(result.data);
      await client.invalidateQueries();
    },
    [client],
  );
  return { run, busy, error };
}
