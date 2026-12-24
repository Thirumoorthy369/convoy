-- P2-03, 04, 06, 07: every change to a trip's membership or state. Each function checks the second
-- factor and the caller's role itself. Errors carry a fixed word the app maps to a message.

create function public.require_2fa() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_2fa_ok() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Locks the trip row so concurrent role, invite and join changes queue up, then checks the role.
create function public.lock_trip_as(p_trip uuid, p_roles public.member_role[])
returns public.member_role
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_2fa();
  v_role public.member_role;
begin
  perform 1 from public.trips t where t.id = p_trip for update;
  select m.role into v_role from public.trip_members m
   where m.trip_id = p_trip and m.user_id = v_user and m.state = 'active';
  if v_role is null or not v_role = any (p_roles) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return v_role;
end $$;

create function public.create_trip(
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
     or char_length(v_label) > 100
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

create function public.my_trips()
returns table (id uuid, name text, status public.trip_status, role public.member_role,
               member_count int, destination_label text, start_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.status, m.role,
         (select count(*)::int from public.trip_members c where c.trip_id = t.id and c.state = 'active'),
         t.destination_label, t.start_at
    from public.trip_members m
    join public.trips t on t.id = m.trip_id
   where public.is_2fa_ok() and m.user_id = auth.uid() and m.state = 'active'
   order by (t.status = 'active') desc, (t.status = 'planned') desc, t.created_at desc
   limit 100
$$;

-- What trip peers may know about each other: name, vehicle and role. Nothing else (RLS-07).
create function public.trip_roster(p_trip uuid)
returns table (user_id uuid, display_name text, vehicle_label text, role public.member_role,
               joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.vehicle_label, m.role, m.joined_at
    from public.trip_members m
    join public.profiles p on p.id = m.user_id
   where public.is_2fa_ok() and public.is_active_member(p_trip)
     and m.trip_id = p_trip and m.state = 'active'
   order by m.role, m.joined_at, p.display_name
$$;

-- invites ------------------------------------------------------------------------------------------
create function public.create_invite(p_trip uuid, p_ttl_hours int default 48, p_max_uses int default 30)
returns table (invite_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; -- Crockford base32
  v_bits bit(40);
  v_code text := '';
  v_status public.trip_status;
begin
  perform public.lock_trip_as(p_trip, array['owner', 'co_leader']::public.member_role[]);
  select t.status into v_status from public.trips t where t.id = p_trip;
  if v_status not in ('planned', 'active') then
    raise exception 'WRONG_STATE' using errcode = 'P0001';
  end if;
  if coalesce(p_ttl_hours, 0) not between 1 and 168 or coalesce(p_max_uses, 0) not between 1 and 100 then
    raise exception 'VALIDATION_FAILED' using errcode = '22023';
  end if;
  if (select count(*) from public.invites i
       where i.trip_id = p_trip and i.revoked_at is null and i.expires_at > now() and i.uses < i.max_uses) >= 10 then
    raise exception 'TOO_MANY_INVITES' using errcode = 'P0001';
  end if;
  -- 40 random bits, 5 per character: uniform, no modulo bias
  v_bits := ('x' || encode(extensions.gen_random_bytes(5), 'hex'))::bit(40);
  for i in 0..7 loop
    v_code := v_code || substr(v_alphabet, substring(v_bits from i * 5 + 1 for 5)::int + 1, 1);
  end loop;
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'invite_created', p_trip::text);
  return query
    insert into public.invites as i (trip_id, code_hash, created_by, expires_at, max_uses)
    values (p_trip, extensions.digest(v_code, 'sha256'), auth.uid(),
            now() + make_interval(hours => p_ttl_hours), p_max_uses)
    returning i.id, v_code, i.expires_at;
end $$;

create function public.list_invites(p_trip uuid)
returns table (id uuid, created_at timestamptz, expires_at timestamptz, max_uses int, uses int,
               revoked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.created_at, i.expires_at, i.max_uses, i.uses, i.revoked_at
    from public.invites i
   where public.is_2fa_ok() and public.is_leader(p_trip) and i.trip_id = p_trip
   order by i.created_at desc
   limit 50
$$;

create function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_trip uuid;
begin
  select i.trip_id into v_trip from public.invites i where i.id = p_invite;
  -- an unknown invite and someone else's look the same
  perform public.lock_trip_as(v_trip, array['owner', 'co_leader']::public.member_role[]);
  update public.invites i set revoked_at = now() where i.id = p_invite and i.revoked_at is null;
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'invite_revoked', v_trip::text);
end $$;

-- Called only by the trip-join server function, which checks the token and the attempt limit.
-- outcome: joined | already_member | full | invalid | forbidden
create function public.redeem_invite(p_user uuid, p_session uuid, p_code_hash bytea)
returns table (outcome text, trip_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_invite public.invites%rowtype;
  v_trip public.trips%rowtype;
  v_state public.member_state;
begin
  if not exists (select 1 from public.session_2fa s
                  where s.session_id = p_session and s.user_id = p_user and s.revoked_at is null) then
    return query select 'forbidden'::text, null::uuid;
    return;
  end if;
  select i.* into v_invite from public.invites i where i.code_hash = p_code_hash;
  -- lock order is trip then invite, the same as every other function here
  select t.* into v_trip from public.trips t where t.id = v_invite.trip_id for update;
  select i.* into v_invite from public.invites i where i.id = v_invite.id for update;
  if v_invite.id is null or v_invite.revoked_at is not null or v_invite.expires_at <= now()
     or v_trip.status not in ('planned', 'active') then
    return query select 'invalid'::text, null::uuid;
    return;
  end if;
  select m.state into v_state from public.trip_members m
   where m.trip_id = v_trip.id and m.user_id = p_user;
  if v_state = 'active' then
    return query select 'already_member'::text, v_trip.id;
  elsif v_state = 'banned' or v_invite.uses >= v_invite.max_uses then
    return query select 'invalid'::text, null::uuid;
  elsif (select count(*) from public.trip_members m
          where m.trip_id = v_trip.id and m.state = 'active') >= v_trip.member_limit then
    return query select 'full'::text, null::uuid;
  else
    insert into public.trip_members as m (trip_id, user_id) values (v_trip.id, p_user)
    on conflict (trip_id, user_id) do update
      set state = 'active', role = 'member', joined_at = now(), quick_status = null, sharing_paused = false;
    update public.invites i set uses = i.uses + 1 where i.id = v_invite.id;
    insert into public.audit_log (actor, action, target) values (p_user, 'trip_joined', v_trip.id::text);
    return query select 'joined'::text, v_trip.id;
  end if;
end $$;

-- roles ----------------------------------------------------------------------------------------------
create function public.set_member_role(p_trip uuid, p_user uuid, p_role public.member_role)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_trip_as(p_trip, array['owner']::public.member_role[]);
  if p_role = 'owner' or p_user = auth.uid() then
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

create function public.remove_member(p_trip uuid, p_user uuid, p_ban boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mine public.member_role;
  v_theirs public.member_role;
begin
  v_mine := public.lock_trip_as(p_trip, array['owner', 'co_leader']::public.member_role[]);
  select m.role into v_theirs from public.trip_members m
   where m.trip_id = p_trip and m.user_id = p_user and (m.state = 'active' or (p_ban and m.state <> 'banned'));
  if v_theirs is null then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0001';
  end if;
  if p_user = auth.uid() or v_theirs = 'owner' or (v_mine = 'co_leader' and v_theirs <> 'member') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.trip_members m
     set state = case when p_ban then 'banned' else 'removed' end::public.member_state, role = 'member'
   where m.trip_id = p_trip and m.user_id = p_user;
  insert into public.audit_log (actor, action, target, meta)
  values (auth.uid(), case when p_ban then 'member_banned' else 'member_removed' end, p_trip::text,
          jsonb_build_object('user', p_user));
end $$;

create function public.transfer_ownership(p_trip uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_trip_as(p_trip, array['owner']::public.member_role[]);
  if p_user = auth.uid() then
    raise exception 'VALIDATION_FAILED' using errcode = '22023';
  end if;
  update public.trip_members m set role = 'owner'
   where m.trip_id = p_trip and m.user_id = p_user and m.state = 'active';
  if not found then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0001';
  end if;
  update public.trip_members m set role = 'co_leader' where m.trip_id = p_trip and m.user_id = auth.uid();
  update public.trips t set owner_id = p_user where t.id = p_trip;
  insert into public.audit_log (actor, action, target, meta)
  values (auth.uid(), 'ownership_transferred', p_trip::text, jsonb_build_object('user', p_user));
end $$;

create function public.leave_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_role public.member_role;
begin
  v_role := public.lock_trip_as(p_trip, array['owner', 'co_leader', 'member']::public.member_role[]);
  if v_role = 'owner' then
    raise exception 'OWNER_MUST_TRANSFER' using errcode = 'P0001';
  end if;
  update public.trip_members m set state = 'left'
   where m.trip_id = p_trip and m.user_id = auth.uid();
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'trip_left', p_trip::text);
end $$;

-- lifecycle -------------------------------------------------------------------------------------------
create function public.start_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_trip_as(p_trip, array['owner', 'co_leader']::public.member_role[]);
  update public.trips t set status = 'active', started_at = now() where t.id = p_trip and t.status = 'planned';
  if not found then
    raise exception 'WRONG_STATE' using errcode = 'P0001';
  end if;
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'trip_started', p_trip::text);
end $$;

create function public.end_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_trip_as(p_trip, array['owner', 'co_leader']::public.member_role[]);
  -- 30 days is the longest retention a member can choose; shorter choices are purged per user (P5-03)
  update public.trips t set status = 'ended', ended_at = now(), purge_after = now() + interval '30 days'
   where t.id = p_trip and t.status in ('planned', 'active');
  if not found then
    raise exception 'WRONG_STATE' using errcode = 'P0001';
  end if;
  update public.invites i set revoked_at = now() where i.trip_id = p_trip and i.revoked_at is null;
  insert into public.audit_log (actor, action, target) values (auth.uid(), 'trip_ended', p_trip::text);
end $$;

do $$
declare f text;
begin
  -- internal helpers and the server-only redeem: nobody but the owner and the server
  foreach f in array array[
    'public.require_2fa()',
    'public.lock_trip_as(uuid,public.member_role[])',
    'public.redeem_invite(uuid,uuid,bytea)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  execute 'grant execute on function public.redeem_invite(uuid,uuid,bytea) to service_role';
  foreach f in array array[
    'public.create_trip(text,text,double precision,double precision,timestamptz,int)',
    'public.my_trips()', 'public.trip_roster(uuid)',
    'public.create_invite(uuid,int,int)', 'public.list_invites(uuid)', 'public.revoke_invite(uuid)',
    'public.set_member_role(uuid,uuid,public.member_role)', 'public.remove_member(uuid,uuid,boolean)',
    'public.transfer_ownership(uuid,uuid)', 'public.leave_trip(uuid)',
    'public.start_trip(uuid)', 'public.end_trip(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
