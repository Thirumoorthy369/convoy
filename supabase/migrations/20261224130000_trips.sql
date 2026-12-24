-- P2-01: trips, members, invites (docs/06 §3, §6, §7). Clients read through row security and may
-- edit a few harmless columns; creating, joining, roles and status go through the functions in the
-- next migration (no client INSERT or DELETE: stricter than docs/06 §7, D-033).
create type public.trip_status as enum ('planned', 'active', 'ended', 'archived');
create type public.member_role as enum ('owner', 'co_leader', 'member');
create type public.member_state as enum ('active', 'left', 'removed', 'banned');

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id),
  name text not null check (char_length(btrim(name)) between 3 and 60),
  destination extensions.geography(Point, 4326),
  destination_label text check (char_length(destination_label) <= 100),
  status public.trip_status not null default 'planned',
  start_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  member_limit int not null default 30 check (member_limit between 2 and 50),
  behind_threshold_m int not null default 2000 check (behind_threshold_m between 200 and 20000),
  behind_seconds int not null default 90 check (behind_seconds between 30 and 600),
  signal_lost_seconds int not null default 120 check (signal_lost_seconds between 60 and 900),
  purge_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.trips (owner_id);
create index on public.trips (status);
create trigger trips_updated_at before update on public.trips
  for each row execute function public.set_updated_at();

create table public.trip_members (
  trip_id uuid references public.trips (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  role public.member_role not null default 'member',
  state public.member_state not null default 'active',
  quick_status text check (quick_status in ('ok', 'stopping', 'need_help', 'low_fuel')),
  sharing_paused boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on public.trip_members (user_id) where state = 'active';

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  code_hash bytea not null unique, -- SHA-256 of the 8-character code; the code is shown once
  created_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  max_uses int not null default 30 check (max_uses between 1 and 100),
  uses int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.invites (trip_id);

create function public.is_active_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                  where m.trip_id = t and m.user_id = auth.uid() and m.state = 'active')
$$;
create function public.is_leader(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                  where m.trip_id = t and m.user_id = auth.uid()
                    and m.state = 'active' and m.role in ('owner', 'co_leader'))
$$;
revoke execute on function public.is_active_member(uuid), public.is_leader(uuid) from public, anon;
grant execute on function public.is_active_member(uuid), public.is_leader(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['trips', 'trip_members', 'invites'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.trips to authenticated;
grant update (name, destination, destination_label, start_at, member_limit,
              behind_threshold_m, behind_seconds, signal_lost_seconds)
  on public.trips to authenticated;
create policy trips_select on public.trips for select to authenticated
  using ((select public.is_2fa_ok()) and public.is_active_member(id));
create policy trips_update_leader on public.trips for update to authenticated
  using ((select public.is_2fa_ok()) and public.is_leader(id) and status in ('planned', 'active'))
  with check ((select public.is_2fa_ok()) and public.is_leader(id));

grant select on public.trip_members to authenticated;
grant update (quick_status, sharing_paused) on public.trip_members to authenticated;
-- leaders also see people who left or were removed or banned
create policy trip_members_select on public.trip_members for select to authenticated
  using ((select public.is_2fa_ok()) and public.is_active_member(trip_id)
         and (state = 'active' or public.is_leader(trip_id)));
create policy trip_members_update_self on public.trip_members for update to authenticated
  using ((select public.is_2fa_ok()) and user_id = (select auth.uid()) and state = 'active')
  with check (user_id = (select auth.uid()));
-- invites: no client policy at all
