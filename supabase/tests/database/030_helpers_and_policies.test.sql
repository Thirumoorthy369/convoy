-- P1-03 / P1-05: is_2fa_ok(), profiles/consents/app_config policies. AUTH-04 (DB level), RLS-06, RLS-09.
begin;
select plan(22);

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'u1@test.invalid', '{"display_name":"User One"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', 'u2@test.invalid', '{"display_name":"User Two"}');
insert into public.consents (user_id, doc, version) values ('00000000-0000-0000-0000-0000000000b2', 'privacy', '1.0');
insert into public.session_2fa (session_id, user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1');

create function pg_temp.claims(uid uuid, twofa boolean, sid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'twofa', twofa, 'session_id', sid)::text, true)
$$;

-- is_2fa_ok -----------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select is(public.is_2fa_ok(), false, 'no claims => not ok');
select pg_temp.claims('00000000-0000-0000-0000-0000000000b1', false, '00000000-0000-0000-0000-0000000000c1');
select is(public.is_2fa_ok(), false, 'twofa=false => not ok');
select set_config('request.jwt.claims', '{"twofa":"yes"}', true);
select is(public.is_2fa_ok(), false, 'non-boolean twofa claim => not ok (no cast error)');
select pg_temp.claims('00000000-0000-0000-0000-0000000000b1', true, '00000000-0000-0000-0000-0000000000c1');
select is(public.is_2fa_ok(), true, 'twofa=true with live session_2fa row => ok');
update public.session_2fa set revoked_at = now() where session_id = '00000000-0000-0000-0000-0000000000c1';
select is(public.is_2fa_ok(), false, 'revoked session_2fa row => not ok even with twofa=true claim (immediate revoke)');
update public.session_2fa set revoked_at = null where session_id = '00000000-0000-0000-0000-0000000000c1';


-- profiles ------------------------------------------------------------------
-- AAL1 (no twofa): nothing visible, nothing writable
select pg_temp.claims('00000000-0000-0000-0000-0000000000b1', false, '00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.profiles), 0, 'AAL1: profiles select returns 0 rows');
select is((select count(*)::int from public.consents), 0, 'AAL1: consents select returns 0 rows');
update public.profiles set vehicle_label = 'hack' where id = '00000000-0000-0000-0000-0000000000b1';
reset role;
select is((select vehicle_label from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), null, 'AAL1: update affected nothing');

-- 2FA ok: own row only
select pg_temp.claims('00000000-0000-0000-0000-0000000000b1', true, '00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.profiles), 1, '2FA: sees exactly one profile');
select is((select id from public.profiles), '00000000-0000-0000-0000-0000000000b1'::uuid, '2FA: it is their own');
update public.profiles set vehicle_label = 'Bullet', ghost_mode = true where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set vehicle_label = 'stolen' where id = '00000000-0000-0000-0000-0000000000b2';
reset role;
select is((select vehicle_label from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'Bullet', '2FA: can update own profile');
select is((select vehicle_label from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'), null, '2FA: cannot update another profile');

-- column-level protection and no insert/delete
select pg_temp.claims('00000000-0000-0000-0000-0000000000b1', true, '00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$ update public.profiles set disabled_at = now() where id = '00000000-0000-0000-0000-0000000000b1' $$, '42501', null, 'cannot set disabled_at');
select throws_ok($$ update public.profiles set id = gen_random_uuid() where id = '00000000-0000-0000-0000-0000000000b1' $$, '42501', null, 'cannot change profile id');
select throws_ok($$ insert into public.profiles (id, display_name) values (gen_random_uuid(), 'Fake') $$, '42501', null, 'cannot insert profiles');
select throws_ok($$ delete from public.profiles where id = '00000000-0000-0000-0000-0000000000b1' $$, '42501', null, 'cannot delete profiles');
reset role;

-- consents: own rows visible with 2FA, never writable directly
select pg_temp.claims('00000000-0000-0000-0000-0000000000b2', true, gen_random_uuid());
-- (b2 has a consent row but no session_2fa row: claim says twofa=true, hook would not have issued it)
set local role authenticated;
select is((select count(*)::int from public.consents), 0, 'twofa claim without a session_2fa row is rejected by is_2fa_ok()');
reset role;
insert into public.session_2fa (session_id, user_id) values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.claims('00000000-0000-0000-0000-0000000000b2', true, '00000000-0000-0000-0000-0000000000c2');
set local role authenticated;
select is((select count(*)::int from public.consents), 1, '2FA: sees own consent');
select throws_ok($$ insert into public.consents (user_id, doc, version) values ('00000000-0000-0000-0000-0000000000b2', 'terms', '1.0') $$, '42501', null, 'cannot insert consents directly (RPC only)');
reset role;

-- app_config: readable by anyone (non-secret), writable by nobody on the client
set local role anon;
select is((select count(*)::int from public.app_config where key = 'legal_versions'), 1, 'anon can read app_config');
select throws_ok($$ update public.app_config set value = '{}' where key = 'maintenance' $$, '42501', null, 'anon cannot write app_config');
reset role;
set local role authenticated;
select throws_ok($$ delete from public.app_config $$, '42501', null, 'authenticated cannot delete app_config');
reset role;

select * from finish();
rollback;
