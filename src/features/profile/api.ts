// The signed-in rider's own profile row and picture. Row security limits both to their owner.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { z } from 'zod';

import type { Result } from '@/features/auth/api';
import { failureFrom } from '@/features/trips/api';
import { getSupabase } from '@/lib/supabase';

const ProfileRow = z.object({
  display_name: z.string(),
  vehicle_label: z.string().nullable(),
  emergency_contact_name: z.string().nullable(),
  emergency_contact_phone: z.string().nullable(),
  avatar_path: z.string().nullable(),
});
export type Profile = z.infer<typeof ProfileRow>;

const COLUMNS = Object.keys(ProfileRow.shape).join(', ');
const avatars = () => getSupabase().storage.from('avatars');

export async function getProfile(userId: string): Promise<Result<Profile>> {
  try {
    const { data, error } = await getSupabase()
      .from('profiles')
      .select(COLUMNS)
      .eq('id', userId)
      .single();
    if (error) return failureFrom(error);
    const parsed = ProfileRow.safeParse(data);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, code: 'INTERNAL' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

export async function saveProfile(userId: string, values: Partial<Profile>): Promise<Result<true>> {
  try {
    const { data, error } = await getSupabase()
      .from('profiles')
      .update(values)
      .eq('id', userId)
      .select('id');
    if (error) return failureFrom(error);
    // row security hides a refusal as "nothing changed"
    return data.length ? { ok: true, data: true } : { ok: false, code: 'FORBIDDEN' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

/**
 * The photo the rider picks, squared and re-encoded small. Re-encoding also drops what a camera
 * writes into the file, including where it was taken. Null when the picker is closed.
 */
export async function pickPhoto(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled) return null;
  const sized = ImageManipulator.manipulate(picked.assets[0]!.uri).resize({ width: 512 });
  const image = await sized.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return saved.base64 ?? null;
}

/** One picture per rider at a fixed address, which the storage rules require. */
export async function uploadAvatar(userId: string, base64: string): Promise<Result<true>> {
  const path = `${userId}/avatar.jpg`;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  try {
    const { error } = await avatars().upload(path, bytes.buffer, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (error) return { ok: false, code: 'PHOTO_FAILED' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
  return saveProfile(userId, { avatar_path: path });
}

/** The row first, so it never points at a picture that is gone. */
export async function removeAvatar(userId: string, path: string): Promise<Result<true>> {
  const cleared = await saveProfile(userId, { avatar_path: null });
  if (!cleared.ok) return cleared;
  try {
    const { error } = await avatars().remove([path]);
    return error ? { ok: false, code: 'PHOTO_FAILED' } : cleared;
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

/** Short-lived links to the pictures the caller may see; riders without one are left out. */
export async function avatarUrls(paths: string[]): Promise<Result<Record<string, string>>> {
  if (paths.length === 0) return { ok: true, data: {} };
  try {
    const { data, error } = await avatars().createSignedUrls(paths, 600);
    if (error) return { ok: false, code: 'INTERNAL' };
    const urls = data.flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : []));
    return { ok: true, data: Object.fromEntries(urls) };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}
