import { avatarUrls, getProfile } from './api';

import { useAuth } from '@/features/auth/AuthProvider';
import { useServer } from '@/features/trips/queries';

export function useProfile() {
  const { userId } = useAuth();
  return useServer(['profile'], () => getProfile(userId!));
}

export function useAvatarUrls(paths: (string | null)[]) {
  const wanted = paths.filter((x): x is string => x !== null).sort();
  return useServer(['avatars', ...wanted], () => avatarUrls(wanted)).data ?? {};
}
