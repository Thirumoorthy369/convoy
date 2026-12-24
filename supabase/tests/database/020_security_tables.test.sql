-- P1-02 / RLS-06: server-only tables are unreachable from client roles, even with a valid 2FA claim.
begin;
select plan(17);

select has_table('public', t, t || ' exists')
  from unnest(array['otp_challenges', 'session_2fa', 'trusted_devices', 'rate_limits']) as t;

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('otp_challenges', 'session_2fa', 'trusted_devices', 'rate_limits', 'audit_log')
      and c.relrowsecurity and c.relforcerowsecurity),
  5, 'RLS enabled and forced on all server-only tables'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public'
     and tablename in ('otp_challenges', 'rate_limits', 'trusted_devices', 'audit_log')
     -- policies for the auth server's own role are not client access
     and roles && array['anon', 'authenticated', 'public']::name[]),
  0, 'no client policies on otp_challenges, rate_limits, trusted_devices, audit_log'
);

-- OTP table constraints (docs/06 §5)
select throws_ok($$ insert into public.otp_challenges (user_id, purpose, code_hash, expires_at)
  values (gen_random_uuid(), 'nonsense', '\x00', now()) $$, '23514', null, 'unknown OTP purpose rejected');
select col_default_is('public', 'otp_challenges', 'max_attempts', '5', 'max_attempts defaults to 5');
select col_default_is('public', 'otp_challenges', 'attempts', '0', 'attempts default 0');

-- Client roles: no access at all (privileges revoked, on top of RLS)
select set_config('request.jwt.claims',
  json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'twofa', true, 'session_id', gen_random_uuid())::text, true);

set local role authenticated;
select throws_ok($$ select * from public.otp_challenges $$, '42501', null, 'authenticated cannot select otp_challenges');
select throws_ok($$ select * from public.session_2fa $$, '42501', null, 'authenticated cannot select session_2fa');
select throws_ok($$ select * from public.rate_limits $$, '42501', null, 'authenticated cannot select rate_limits');
select throws_ok($$ select * from public.audit_log $$, '42501', null, 'authenticated cannot select audit_log');
select throws_ok($$ insert into public.session_2fa (session_id, user_id) values (gen_random_uuid(), gen_random_uuid()) $$, '42501', null, 'authenticated cannot forge a session_2fa row');
select throws_ok($$ select * from public.trusted_devices $$, '42501', null, 'authenticated cannot select trusted_devices');
reset role;

set local role anon;
select throws_ok($$ select * from public.otp_challenges $$, '42501', null, 'anon cannot select otp_challenges');
select throws_ok($$ select * from public.session_2fa $$, '42501', null, 'anon cannot select session_2fa');
reset role;

select * from finish();
rollback;
