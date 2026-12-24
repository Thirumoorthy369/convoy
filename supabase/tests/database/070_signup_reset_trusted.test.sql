-- P1-13: reset grants, trusted devices, account lookup, and logout revoking the second factor (F-005).
begin;
select plan(35);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000b01', 'authenticated', 'authenticated', 'Known@test.invalid',
     extensions.crypt('correct horse battery', extensions.gen_salt('bf', 10)), now()),
  ('00000000-0000-0000-0000-000000000b02', 'authenticated', 'authenticated', 'pending@test.invalid', 'x', null);

-- server only
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
  from unnest(array['anon', 'authenticated']) r,
       unnest(array[
         'public.auth_user_by_email(text)',
         'public.password_matches(uuid,text)',
         'public.consume_reset_grant(uuid,bytea)',
         'public.redeem_trusted_device(uuid,bytea)',
         'public.revoke_user_access(uuid)']) f;
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.reset_grants'::regclass), 'reset_grants has RLS forced');
select ok(not has_table_privilege('authenticated', 'public.reset_grants', 'select, insert, update, delete'), 'no client access to reset_grants');

-- lookup and password check
select is((select confirmed from public.auth_user_by_email('known@TEST.invalid')), true, 'lookup ignores case');
select is((select confirmed from public.auth_user_by_email('pending@test.invalid')), false, 'unconfirmed is reported');
select is((select count(*)::int from public.auth_user_by_email('nobody@test.invalid')), 0, 'unknown email gives no row');
select is(public.password_matches('00000000-0000-0000-0000-000000000b01', 'correct horse battery'), true, 'right password matches');
select is(public.password_matches('00000000-0000-0000-0000-000000000b01', 'wrong'), false, 'wrong password does not');

-- reset grant: right hash, once, not expired, own user
insert into public.reset_grants (user_id, token_hash, expires_at)
  values ('00000000-0000-0000-0000-000000000b01', decode('aa', 'hex'), now() + interval '10 minutes');
select is(public.consume_reset_grant('00000000-0000-0000-0000-000000000b01', decode('bb', 'hex')), false, 'wrong token refused');
select is(public.consume_reset_grant('00000000-0000-0000-0000-000000000b02', decode('aa', 'hex')), false, 'another user refused');
select is(public.consume_reset_grant('00000000-0000-0000-0000-000000000b01', decode('aa', 'hex')), true, 'right token accepted');
select is(public.consume_reset_grant('00000000-0000-0000-0000-000000000b01', decode('aa', 'hex')), false, 'only once');
insert into public.reset_grants (user_id, token_hash, expires_at)
  values ('00000000-0000-0000-0000-000000000b01', decode('aa', 'hex'), now() - interval '1 second');
select is(public.consume_reset_grant('00000000-0000-0000-0000-000000000b01', decode('aa', 'hex')), false, 'expired refused');

-- trusted devices (AUTH-17/18)
insert into public.trusted_devices (user_id, token_hash, expires_at, single_use, revoked_at) values
  ('00000000-0000-0000-0000-000000000b01', decode('01', 'hex'), now() + interval '30 days', false, null),
  ('00000000-0000-0000-0000-000000000b01', decode('02', 'hex'), now() - interval '1 second', false, null),
  ('00000000-0000-0000-0000-000000000b01', decode('03', 'hex'), now() + interval '30 days', false, now()),
  ('00000000-0000-0000-0000-000000000b01', decode('04', 'hex'), now() + interval '5 minutes', true, null);
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('01', 'hex')), true, 'valid device accepted');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('01', 'hex')), true, 'and accepted again');
select ok((select last_used_at is not null from public.trusted_devices where token_hash = decode('01', 'hex')), 'last use recorded');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b02', decode('01', 'hex')), false, 'stolen token on another account refused');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('02', 'hex')), false, 'expired refused');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('03', 'hex')), false, 'revoked refused');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('04', 'hex')), true, 'one-time grant works');
select is(public.redeem_trusted_device('00000000-0000-0000-0000-000000000b01', decode('04', 'hex')), false, 'one-time grant works only once');

-- logout: deleting the auth session revokes its second factor (F-005 / AUTH-21)
insert into auth.sessions (id, user_id) values
  ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000b01'),
  ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000b01');
insert into public.session_2fa (session_id, user_id) values
  ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000b01'),
  ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000b01');
delete from auth.sessions where id = '00000000-0000-0000-0000-000000000c01';
select ok((select revoked_at is not null from public.session_2fa where session_id = '00000000-0000-0000-0000-000000000c01'), 'signed-out session is revoked');
select ok((select revoked_at is null from public.session_2fa where session_id = '00000000-0000-0000-0000-000000000c02'), 'other sessions are untouched');

-- revoke everything (password reset, AUTH-16)
select public.revoke_user_access('00000000-0000-0000-0000-000000000b01') \gset
select is((select count(*)::int from auth.sessions where user_id = '00000000-0000-0000-0000-000000000b01'), 0, 'all sessions removed');
select is((select count(*)::int from public.session_2fa where user_id = '00000000-0000-0000-0000-000000000b01' and revoked_at is null), 0, 'all second factors revoked');
select is((select count(*)::int from public.trusted_devices where user_id = '00000000-0000-0000-0000-000000000b01' and revoked_at is null), 0, 'all trusted devices revoked');

select * from finish();
rollback;
