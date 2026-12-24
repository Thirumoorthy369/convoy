-- P2-03, 04, 06, 07: trip actions. F-06 bounds, F-07 invites, F-08 roles (EDGE-20..23, 26).
begin;
select plan(49);

insert into auth.users (id, aud, role, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000a00' || n)::uuid, 'authenticated', 'authenticated',
       't' || n || '@test.invalid', json_build_object('display_name', 'User ' || n)
  from generate_series(1, 5) n;
insert into public.session_2fa (session_id, user_id)
select ('00000000-0000-0000-0000-00000000b00' || n)::uuid, ('00000000-0000-0000-0000-00000000a00' || n)::uuid
  from generate_series(1, 5) n;

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000a00' || n)::uuid $$;
create function pg_temp.sid(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000b00' || n)::uuid $$;
create function pg_temp.login(n int, twofa boolean default true) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated',
    'twofa', twofa, 'session_id', pg_temp.sid(n))::text, true);
  select set_config('role', 'authenticated', true);
$$;
create temp table ctx (trip uuid, code text, invite uuid);
grant all on ctx to authenticated;
insert into ctx default values;
create function pg_temp.trip() returns uuid language sql as $$ select trip from ctx $$;
-- what the server function does with a typed code
create function pg_temp.join(n int, p_code text) returns text language sql as $$
  select outcome from public.redeem_invite(pg_temp.uid(n), pg_temp.sid(n), extensions.digest(p_code, 'sha256'))
$$;
create function pg_temp.role_of(n int) returns text language sql as $$
  select role::text || '/' || state::text from public.trip_members where trip_id = pg_temp.trip() and user_id = pg_temp.uid(n)
$$;

-- create --------------------------------------------------------------------
select pg_temp.login(1, false);
select throws_ok($$ select public.create_trip('Coast run') $$, '42501', 'FORBIDDEN', 'create needs the second factor');
reset role;
select pg_temp.login(1);
select throws_ok($$ select public.create_trip('  ab  ') $$, '22023', 'VALIDATION_FAILED', 'name under 3 refused');
select throws_ok($$ select public.create_trip(repeat('x', 61)) $$, '22023', 'VALIDATION_FAILED', 'name over 60 refused');
select throws_ok($$ select public.create_trip('Coast run', p_member_limit => 51) $$, '22023', 'VALIDATION_FAILED', 'member limit over 50 refused');
select throws_ok($$ select public.create_trip('Coast run', p_lat => 91, p_lng => 0) $$, '22023', 'VALIDATION_FAILED', 'latitude out of range refused');
select throws_ok($$ select public.create_trip('Coast run', p_lat => 10) $$, '22023', 'VALIDATION_FAILED', 'half a destination refused');
update ctx set trip = public.create_trip('  Coast run  ', p_destination_label => 'Pondicherry', p_lat => 11.93, p_lng => 79.83, p_member_limit => 3);
reset role;
select is((select name from public.trips where id = pg_temp.trip()), 'Coast run', 'name is trimmed');
select is(pg_temp.role_of(1), 'owner/active', 'creator is the owner');

-- invites --------------------------------------------------------------------
select pg_temp.login(2);
select throws_ok($$ select * from public.create_invite(pg_temp.trip()) $$, '42501', 'FORBIDDEN', 'outsider cannot invite');
reset role;
select pg_temp.login(1);
update ctx set (invite, code) = (select invite_id, code from public.create_invite(pg_temp.trip()));
reset role;
select matches((select code from ctx), '^[0-9A-HJKMNP-TV-Z]{8}$', 'code is 8 Crockford characters');
select is((select code_hash from public.invites where id = (select invite from ctx)),
          (select extensions.digest(code, 'sha256') from ctx), 'only the hash is stored');
select ok((select expires_at between now() + interval '47 hours' and now() + interval '49 hours' from public.invites), 'expires in 48 h by default');
select ok(not has_function_privilege('authenticated', 'public.redeem_invite(uuid,uuid,bytea)', 'execute'), 'clients cannot redeem directly');

-- join ---------------------------------------------------------------------
select is(pg_temp.join(2, (select code from ctx)), 'joined', 'valid code joins');
select is(pg_temp.role_of(2), 'member/active', 'as a member');
select is(pg_temp.join(2, (select code from ctx)), 'already_member', 'second time: already a member');
select is((select uses from public.invites where id = (select invite from ctx)), 1, 'uses counted once');
select is(pg_temp.join(3, 'ZZZZZZZZ'), 'invalid', 'unknown code');
select is((select outcome from public.redeem_invite(pg_temp.uid(3), gen_random_uuid(), (select extensions.digest(code, 'sha256') from ctx))),
          'forbidden', 'a session without a live second factor cannot join');
select is(pg_temp.join(3, (select code from ctx)), 'joined', 'third member fills the trip');
select is(pg_temp.join(4, (select code from ctx)), 'full', 'no room: full (EDGE-21)');

-- roles ----------------------------------------------------------------------
select pg_temp.login(2);
select throws_ok($$ select public.set_member_role(pg_temp.trip(), pg_temp.uid(2), 'co_leader') $$, '42501', 'FORBIDDEN', 'member cannot promote self');
select throws_ok($$ select public.remove_member(pg_temp.trip(), pg_temp.uid(3)) $$, '42501', 'FORBIDDEN', 'member cannot remove anyone');
reset role;
select pg_temp.login(1);
select throws_ok($$ select public.set_member_role(pg_temp.trip(), pg_temp.uid(2), 'owner') $$, '22023', 'VALIDATION_FAILED', 'owner is assigned by transfer only');
select throws_ok($$ select public.leave_trip(pg_temp.trip()) $$, 'P0001', 'OWNER_MUST_TRANSFER', 'owner cannot just leave (EDGE-22)');
select lives_ok($$ select public.set_member_role(pg_temp.trip(), pg_temp.uid(2), 'co_leader') $$, 'owner promotes');
reset role;
select pg_temp.login(2);
select throws_ok($$ select public.remove_member(pg_temp.trip(), pg_temp.uid(1)) $$, '42501', 'FORBIDDEN', 'co-leader cannot remove the owner');
select throws_ok($$ select public.set_member_role(pg_temp.trip(), pg_temp.uid(3), 'co_leader') $$, '42501', 'FORBIDDEN', 'co-leader cannot promote');
select lives_ok($$ select public.remove_member(pg_temp.trip(), pg_temp.uid(3)) $$, 'co-leader removes a member');
reset role;
select is(pg_temp.role_of(3), 'member/removed', 'removed');
select is(pg_temp.join(3, (select code from ctx)), 'joined', 'a removed member may rejoin with a live invite');
select pg_temp.login(1);
select lives_ok($$ select public.remove_member(pg_temp.trip(), pg_temp.uid(3), true) $$, 'owner bans');
reset role;
select is(pg_temp.join(3, (select code from ctx)), 'invalid', 'banned: same answer as a bad code (EDGE-23)');
select pg_temp.login(1);
select lives_ok($$ select public.transfer_ownership(pg_temp.trip(), pg_temp.uid(2)) $$, 'owner transfers');
reset role;
select is(pg_temp.role_of(1) || ' ' || pg_temp.role_of(2), 'co_leader/active owner/active', 'roles swapped');
select is((select owner_id from public.trips where id = pg_temp.trip()), pg_temp.uid(2), 'trip owner updated');
select pg_temp.login(1);
select lives_ok($$ select public.leave_trip(pg_temp.trip()) $$, 'former owner can leave');
reset role;
select is(pg_temp.role_of(1), 'co_leader/left', 'left');

-- revoke, limits, lifecycle -----------------------------------------------------
select pg_temp.login(2);
select lives_ok($$ select public.revoke_invite((select invite from ctx)) $$, 'leader revokes');
reset role;
select is(pg_temp.join(4, (select code from ctx)), 'invalid', 'revoked code refused');
select pg_temp.login(2);
select lives_ok($$ select public.create_invite(pg_temp.trip()) from generate_series(1, 10) $$, 'ten live invites allowed');
select throws_ok($$ select * from public.create_invite(pg_temp.trip()) $$, 'P0001', 'TOO_MANY_INVITES', 'the eleventh is refused (EDGE-26)');
select is((select count(*)::int from public.list_invites(pg_temp.trip())), 11, 'leader lists invites without codes');
select results_eq($$ select name, status::text, role::text, member_count from public.my_trips() $$,
                  $$ values ('Coast run'::text, 'planned'::text, 'owner'::text, 1) $$, 'my_trips lists my active trips');
select lives_ok($$ select public.start_trip(pg_temp.trip()) $$, 'leader starts');
select throws_ok($$ select public.start_trip(pg_temp.trip()) $$, 'P0001', 'WRONG_STATE', 'cannot start twice');
select lives_ok($$ select public.end_trip(pg_temp.trip()) $$, 'leader ends');
reset role;
select ok((select status = 'ended' and started_at is not null and ended_at is not null and purge_after > now() + interval '29 days'
             from public.trips where id = pg_temp.trip()), 'ended with a purge date');

select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('require_2fa', 'lock_trip_as', 'create_trip', 'my_trips', 'trip_roster', 'create_invite',
          'list_invites', 'revoke_invite', 'redeem_invite', 'set_member_role', 'remove_member',
          'transfer_ownership', 'leave_trip', 'start_trip', 'end_trip', 'is_active_member', 'is_leader')
        and has_function_privilege('anon', p.oid, 'execute') $$,
  'signed-out callers can run none of the trip functions');

select * from finish();
rollback;
