// Trip calls. Reading and changing go through database functions; joining goes through trip-join.
import { z } from 'zod';

import { call, type Failure, type Result } from '@/features/auth/api';
import { getSupabase } from '@/lib/supabase';

const Status = z.enum(['planned', 'active', 'ended', 'archived']);
const Role = z.enum(['owner', 'co_leader', 'member']);

const Trip = z.object({
  id: z.string(),
  name: z.string(),
  status: Status,
  role: Role,
  member_count: z.number(),
  destination_label: z.string().nullable(),
  start_at: z.string().nullable(),
  destination_lat: z.number().nullable(),
  destination_lng: z.number().nullable(),
  member_limit: z.number(),
  behind_threshold_m: z.number(),
  behind_seconds: z.number(),
  signal_lost_seconds: z.number(),
});
const Member = z.object({
  user_id: z.string(),
  display_name: z.string(),
  vehicle_label: z.string().nullable(),
  role: Role,
  joined_at: z.string(),
  avatar_path: z.string().nullable(),
});
const Invite = z.object({
  id: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
  max_uses: z.number(),
  uses: z.number(),
  revoked_at: z.string().nullable(),
});
const NewInvite = z.object({ invite_id: z.string(), code: z.string(), expires_at: z.string() });
const Joined = z.object({ ok: z.literal(true), trip_id: z.string(), already_member: z.boolean() });

export type TripRole = z.infer<typeof Role>;
export type TripSummary = z.infer<typeof Trip>;
export type TripMember = z.infer<typeof Member>;
export type TripInvite = z.infer<typeof Invite>;

// The fixed words the database functions raise; anything else is not shown to the user.
const KNOWN = new Set([
  'FORBIDDEN',
  'VALIDATION_FAILED',
  'RATE_LIMITED',
  'TOO_MANY_INVITES',
  'WRONG_STATE',
  'NOT_A_MEMBER',
  'OWNER_MUST_TRANSFER',
]);

export function failureFrom(error: { message: string; code?: string }): Failure {
  if (KNOWN.has(error.message)) return { ok: false, code: error.message };
  // no database error code means the request never got an answer
  return { ok: false, code: error.code ? 'INTERNAL' : 'NETWORK' };
}

async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<Result<T>> {
  try {
    const { data, error } = await getSupabase().rpc(name, args);
    if (error) return failureFrom(error);
    const parsed = schema.safeParse(data);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, code: 'INTERNAL' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

/** For functions that return nothing. */
const Done = z.unknown();

export const listTrips = () => rpc('my_trips', {}, z.array(Trip));
export const listMembers = (trip: string) => rpc('trip_roster', { p_trip: trip }, z.array(Member));

export const createTrip = (
  name: string,
  destination: string,
  pin: { latitude: number; longitude: number } | null,
  startAt: Date | null,
) =>
  rpc(
    'create_trip',
    {
      p_name: name,
      p_destination_label: destination || null,
      // left out when not chosen: the database defaults them to nothing
      ...(pin ? { p_lat: pin.latitude, p_lng: pin.longitude } : {}),
      ...(startAt ? { p_start_at: startAt.toISOString() } : {}),
      p_member_limit: 30,
    },
    z.string(),
  );

type TripChanges = {
  name: string | null;
  destination_label: string | null;
  destination: string | null;
  behind_seconds: number | null;
  signal_lost_seconds: number | null;
  member_limit: number | null;
  behind_threshold_m: number;
};

/** A direct row update: row security allows it to leaders of a trip that is still on. */
export async function updateTrip(trip: string, changes: TripChanges): Promise<Result<true>> {
  try {
    const { data, error } = await getSupabase()
      .from('trips')
      .update(changes)
      .eq('id', trip)
      .select('id');
    if (error) return failureFrom(error);
    // row security hides a refusal as "nothing changed"
    return data.length ? { ok: true, data: true } : { ok: false, code: 'FORBIDDEN' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}
export const joinTrip = (code: string) => call('trip-join', { code }, Joined);

export const listInvites = (trip: string) => rpc('list_invites', { p_trip: trip }, z.array(Invite));
export const createInvite = (trip: string, hours: number, uses: number) =>
  rpc(
    'create_invite',
    { p_trip: trip, p_ttl_hours: hours, p_max_uses: uses },
    z.array(NewInvite).length(1),
  );
export const revokeInvite = (invite: string) => rpc('revoke_invite', { p_invite: invite }, Done);

export const setMemberRole = (trip: string, user: string, role: 'co_leader' | 'member') =>
  rpc('set_member_role', { p_trip: trip, p_user: user, p_role: role }, Done);
export const removeMember = (trip: string, user: string, ban: boolean) =>
  rpc('remove_member', { p_trip: trip, p_user: user, p_ban: ban }, Done);
export const transferOwnership = (trip: string, user: string) =>
  rpc('transfer_ownership', { p_trip: trip, p_user: user }, Done);
export const leaveTrip = (trip: string) => rpc('leave_trip', { p_trip: trip }, Done);
export const startTrip = (trip: string) => rpc('start_trip', { p_trip: trip }, Done);
export const endTrip = (trip: string) => rpc('end_trip', { p_trip: trip }, Done);
