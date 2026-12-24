-- Found by hostile testing (__tests__/integration/attack.itest.ts): btrim() only strips spaces, so a
-- name made of line breaks or invisible characters was accepted; a trip could start at 'infinity';
-- a missing role surfaced as a raw database error.

-- Text shown to other people: something visible, and nothing that breaks or reorders a line.
create function public.is_clean_text(t text) returns boolean
language sql immutable set search_path = '' as $$
  select t !~ '[[:cntrl:]\u2028\u2029\u202a-\u202e\u2066-\u2069]'
     and regexp_replace(t, '[[:space:]\u00a0\u200b-\u200f\u2060-\u2064\u3000\ufeff]', '', 'g') <> ''
$$;
revoke execute on function public.is_clean_text(text) from public, anon;
grant execute on function public.is_clean_text(text) to authenticated, service_role;

alter table public.profiles
  add constraint profiles_display_name_clean check (public.is_clean_text(display_name)),
  add constraint profiles_vehicle_label_clean
    check (vehicle_label = '' or public.is_clean_text(vehicle_label));

alter table public.trips
  add constraint trips_name_clean check (public.is_clean_text(name)),
  add constraint trips_destination_label_clean
    check (destination_label = '' or public.is_clean_text(destination_label)),
  add constraint trips_start_at_finite check (isfinite(start_at));

-- Sign-up metadata must never make account creation fail: fall back to the default name.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
begin
  if char_length(v_name) < 2 or not public.is_clean_text(v_name) then
    v_name := 'Rider';
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name);
  return new;
end $$;

create or replace function public.create_trip(
  p_name text,
  p_destination_label text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_start_at timestamptz default null,
  p_member_limit int default 30
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_2fa();
  v_name text := btrim(coalesce(p_name, ''));
  v_label text := nullif(btrim(coalesce(p_destination_label, '')), '');
  v_trip uuid;
begin
  if char_length(v_name) not between 3 and 60
     or not public.is_clean_text(v_name)
     or char_length(v_label) > 100
     or not public.is_clean_text(v_label)
     or not isfinite(p_start_at)
     or coalesce(p_member_limit, 0) not between 2 and 50
     or (p_lat is null) <> (p_lng is null)
     or p_lat not between -90 and 90
     or p_lng not between -180 and 180 then
    raise exception 'VALIDATION_FAILED' using errcode = '22023';
  end if;
  if not (select h.allowed from public.rate_limit_hit('trip_create:' || v_user::text, 20, 86400) h) then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  insert into public.trips (owner_id, name, destination, destination_label, start_at, member_limit)
  values (v_user, v_name,
          case when p_lat is null then null
               else extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end,
          v_label, p_start_at, p_member_limit)
  returning id into v_trip;
  insert into public.trip_members (trip_id, user_id, role) values (v_trip, v_user, 'owner');
  insert into public.audit_log (actor, action, target) values (v_user, 'trip_created', v_trip::text);
  return v_trip;
end $$;

create or replace function public.set_member_role(p_trip uuid, p_user uuid, p_role public.member_role)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_trip_as(p_trip, array['owner']::public.member_role[]);
  if p_role is null or p_role = 'owner' or p_user = auth.uid() then
    raise exception 'VALIDATION_FAILED' using errcode = '22023';
  end if;
  update public.trip_members m set role = p_role
   where m.trip_id = p_trip and m.user_id = p_user and m.state = 'active';
  if not found then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0001';
  end if;
  insert into public.audit_log (actor, action, target, meta)
  values (auth.uid(), 'member_role', p_trip::text, jsonb_build_object('user', p_user, 'role', p_role));
end $$;
