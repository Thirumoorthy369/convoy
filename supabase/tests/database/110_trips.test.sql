-- P2-01 / P2-02: trip tables, membership helpers and row security (RLS-01, 03, 07, 11).
begin;
select plan(28);

insert into auth.users (id, aud, role, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000a00' || n)::uuid, 'authenticated', 'authenticated',
       't' || n || '@test.invalid', json_build_object('display_name', 'User ' || n)
  from generate_series(1, 5) n;
insert into public.session_2fa (session_id, user_id)
select ('00000000-0000-0000-0000-00000000b00' || n)::uuid, ('00000000-0000-0000-0000-00000000a00' || n)::uuid
  from generate_series(1, 5) n;
update public.profiles set emergency_contact_phone = '+91 99999 99999', vehicle_label = 'Red bike'
 where id = '00000000-0000-0000-0000-00000000a001';

-- trip 1: 1 owner, 2 co-leader, 3 member, 5 removed. trip 2: 4 owner.
insert into public.trips (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a001', 'Coast run'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000a004', 'Hill run');
insert into public.trip_members (trip_id, user_id, role, state) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a001', 'owner', 'active'),
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a002', 'co_leader', 'active'),
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a003', 'member', 'active'),
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a005', 'member', 'removed'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000a004', 'owner', 'active');

create function pg_temp.login(n int, twofa boolean default true) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-0000-0000-00000000a00' || n, 'role', 'authenticated', 'twofa', twofa,
    'session_id', '00000000-0000-0000-0000-00000000b00' || n)::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- anon and password-only sessions -------------------------------------------
set local role anon;
select throws_ok('select * from public.trips', '42501', null, 'anon: no trips');
select throws_ok('select * from public.trip_members', '42501', null, 'anon: no members');
select throws_ok('select * from public.invites', '42501', null, 'anon: no invites');
reset role;
select pg_temp.login(1, false);
select is((select count(*)::int from public.trips), 0, 'no second factor: no trips');
select is((select count(*)::int from public.trip_members), 0, 'no second factor: no members');
select is((select count(*)::int from public.trip_roster('00000000-0000-0000-0000-00000000c001')), 0, 'no second factor: empty roster');
reset role;

-- member ---------------------------------------------------------------------
select pg_temp.login(3);
select results_eq('select name from public.trips', $$ values ('Coast run'::text) $$, 'member sees only their trip (RLS-01)');
select is((select count(*)::int from public.trip_members), 3, 'member sees active members only');
select is((select count(*)::int from public.trip_members where trip_id = '00000000-0000-0000-0000-00000000c002'), 0, 'member sees nothing of another trip');
select throws_ok('select * from public.invites', '42501', null, 'invites are not readable');
select throws_ok($$ update public.trip_members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000a003' $$, '42501', null, 'cannot promote self (RLS-03)');
select throws_ok($$ update public.trip_members set state = 'active' $$, '42501', null, 'cannot change membership state');
select throws_ok($$ insert into public.trip_members (trip_id, user_id) values ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000a003') $$, '42501', null, 'cannot add themselves to a trip');
select throws_ok($$ insert into public.trips (owner_id, name) values ('00000000-0000-0000-0000-00000000a003', 'Direct') $$, '42501', null, 'trips are created through the function only');
select throws_ok('delete from public.trips', '42501', null, 'no client delete');
update public.trips set name = 'Renamed by member';
update public.trip_members set quick_status = 'low_fuel' where user_id = '00000000-0000-0000-0000-00000000a003';
update public.trip_members set quick_status = 'need_help' where user_id = '00000000-0000-0000-0000-00000000a001';
reset role;
select is((select name from public.trips where id = '00000000-0000-0000-0000-00000000c001'), 'Coast run', 'member cannot rename the trip');
select results_eq(
  $$ select user_id, quick_status from public.trip_members where quick_status is not null $$,
  $$ values ('00000000-0000-0000-0000-00000000a003'::uuid, 'low_fuel'::text) $$,
  'member sets only their own status');

-- leader ---------------------------------------------------------------------
select pg_temp.login(2);
select is((select count(*)::int from public.trip_members), 4, 'leader also sees removed members');
update public.trips set name = 'Coast run 2';
select throws_ok($$ update public.trips set owner_id = '00000000-0000-0000-0000-00000000a002' $$, '42501', null, 'cannot take ownership by update');
select throws_ok($$ update public.trips set status = 'active' $$, '42501', null, 'status changes through the function only');
select throws_ok($$ update public.trips set name = '  a  ' where id = '00000000-0000-0000-0000-00000000c001' $$, '23514', null, 'blank-padded short name refused');
reset role;
select results_eq('select name from public.trips order by name', $$ values ('Coast run 2'::text), ('Hill run'::text) $$, 'leader renames their trip only');

-- removed member and outsider -------------------------------------------------
select pg_temp.login(5);
select is((select count(*)::int from public.trips), 0, 'removed member: no trips');
select is((select count(*)::int from public.trip_members), 0, 'removed member: no members');
select is((select count(*)::int from public.trip_roster('00000000-0000-0000-0000-00000000c001')), 0, 'removed member: empty roster');
reset role;
select pg_temp.login(4);
select is((select count(*)::int from public.trip_roster('00000000-0000-0000-0000-00000000c001')), 0, 'outsider: empty roster');
reset role;

-- roster exposes safe columns only (RLS-07) -------------------------------------
select pg_temp.login(3);
select results_eq(
  $$ select display_name, vehicle_label, role::text from public.trip_roster('00000000-0000-0000-0000-00000000c001') $$,
  $$ values ('User 1'::text, 'Red bike'::text, 'owner'::text), ('User 2', null, 'co_leader'), ('User 3', null, 'member') $$,
  'roster: active members with names, leaders first');
reset role;
select is(
  (select count(*)::int from information_schema.routines r join information_schema.parameters p using (specific_name)
    where r.routine_name = 'trip_roster' and p.parameter_mode = 'OUT' and p.parameter_name like 'emergency%'), 0,
  'roster has no emergency contact columns');

select * from finish();
rollback;
