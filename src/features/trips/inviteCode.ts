// What an invite code looks like, and the link that carries it (F-07, docs/09 §11).
import { createURL } from 'expo-linking';
import { z } from 'zod';

const Code = z
  .string()
  .max(20)
  .transform((raw) => raw.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/));

/** The code as the server expects it, or null when the text cannot be one. */
export const parseCode = (raw: unknown): string | null => Code.safeParse(raw).data ?? null;

export const spacedCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Opens the app: convoy:// in an installed build, exp:// while running in Expo Go. */
export const inviteLink = (code: string) => createURL(`join/${code}`);
