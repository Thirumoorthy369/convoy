-- P2-19: profile fields and the private avatar bucket (F-05, RLS-07, RLS-08, VAPT-29).
begin;
select plan(19);

insert into auth.users (id, aud, role, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000a00' || n)::uuid, 'authenticated', 'authenticated',
       'p' || n || '@test.invalid', json_build_object('display_name', 'User ' || n)
  from generate_series(1, 3) n;
insert into public.session_2fa (session_id, user_id)
select ('00000000-0000-0000-0000-00000000b00' || n)::uuid, ('00000000-0000-0000-0000-00000000a00' || n)::uuid
  from generate_series(1, 3) n;

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000a00' || n)::uuid $$;
create function pg_temp.login(n int, twofa boolean default true) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated',
    'twofa', twofa, 'session_id', ('00000000-0000-0000-0000-00000000b00' || n))::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.avatar(n int) returns text language sql immutable as $$
  select pg_temp.uid(n)::text || '/avatar.jpg' $$;
create function pg_temp.put(n int, p_name text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id) values ('avatars', p_name, pg_temp.uid(n)::text)
$$;
create function pg_temp.seen(n int) returns int language sql as $$
  select count(*)::int from storage.objects where bucket_id = 'avatars' and name = pg_temp.avatar(n)
$$;

select is((select (public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'avatars'),
          '(f,1048576,{image/jpeg})', 'avatar bucket is private, 1 MB, JPEG only');

-- who may write ------------------------------------------------------------
select pg_temp.login(1, false);
select throws_ok($$ select pg_temp.put(1, pg_temp.avatar(1)) $$, '42501', null, 'no upload without the second factor');
reset role;
select pg_temp.login(1);
select lives_ok($$ select pg_temp.put(1, pg_temp.avatar(1)) $$, 'own picture can be uploaded');
select throws_ok($$ select pg_temp.put(1, pg_temp.avatar(2)) $$, '42501', null, 'not into someone else''s folder');
select throws_ok($$ select pg_temp.put(1, pg_temp.uid(1)::text || '/extra.jpg') $$, '42501', null, 'only the one file name');
select throws_ok($$ select pg_temp.put(1, pg_temp.uid(1)::text || '/../' || pg_temp.avatar(2)) $$, '42501', null, 'no path traversal');

-- the profile row points only at its own picture ----------------------------
select lives_ok($$ update public.profiles set avatar_path = pg_temp.avatar(1) where id = pg_temp.uid(1) $$, 'own path accepted');
select throws_ok($$ update public.profiles set avatar_path = pg_temp.avatar(2) where id = pg_temp.uid(1) $$, '23514', null, 'another path refused');
select throws_ok($$ update public.profiles set emergency_contact_name = E'\n\n' where id = pg_temp.uid(1) $$, '23514', null, 'blank contact name refused');
select lives_ok($$ update public.profiles set emergency_contact_name = 'Meera', emergency_contact_phone = '+91 98400 00000' where id = pg_temp.uid(1) $$, 'contact saved');
reset role;

-- who may read -------------------------------------------------------------
select pg_temp.login(2);
select is(pg_temp.seen(1), 0, 'a stranger cannot read the picture');
reset role;
insert into public.trips (id, owner_id, name) values ('00000000-0000-0000-0000-00000000c001', pg_temp.uid(1), 'Coast run');
insert into public.trip_members (trip_id, user_id, role)
values ('00000000-0000-0000-0000-00000000c001', pg_temp.uid(1), 'owner'),
       ('00000000-0000-0000-0000-00000000c001', pg_temp.uid(2), 'member');
select pg_temp.login(2);
select is(pg_temp.seen(1), 1, 'a rider in the same trip can');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(1)), 0, 'but never the profile row (emergency contact)');
select is((select avatar_path from public.trip_roster('00000000-0000-0000-0000-00000000c001') where user_id = pg_temp.uid(1)),
          pg_temp.avatar(1), 'the roster carries the picture path');
reset role;
select pg_temp.login(2, false);
select is(pg_temp.seen(1), 0, 'not without the second factor');
reset role;
select pg_temp.login(3);
select is(pg_temp.seen(1), 0, 'not from outside the trip');
reset role;
update public.trip_members set state = 'removed' where user_id = pg_temp.uid(2);
select pg_temp.login(2);
select is(pg_temp.seen(1), 0, 'not after being removed');
reset role;

set local role anon;
select is(pg_temp.seen(1), 0, 'never anonymously');
reset role;
select ok(not has_function_privilege('anon', 'public.shares_trip_with(text)', 'execute'), 'anon cannot probe who rides together');

select * from finish();
rollback;
