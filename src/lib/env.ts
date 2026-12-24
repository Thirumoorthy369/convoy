// Public client settings. Metro inlines EXPO_PUBLIC_* only when referenced literally.
import { z } from 'zod';

const Env = z.object({ url: z.url(), anonKey: z.string().min(20) });
export type PublicEnv = z.infer<typeof Env>;

export function readEnv(url: string | undefined, anonKey: string | undefined): PublicEnv | null {
  const parsed = Env.safeParse({ url, anonKey });
  return parsed.success ? parsed.data : null;
}

export const publicEnv = readEnv(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
);
