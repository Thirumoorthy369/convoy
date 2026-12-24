-- P1-32: per-account lockout through the password verification hook (docs/01 §7).
begin;
select plan(17);

insert into auth.users (id, aud, role, email) values ('00000000-0000-0000-0000-000000000e01', 'authenticated', 'authenticated', 'l@test.invalid');

create function pg_temp.attempt(ok boolean) returns text language sql as $$
  select public.password_verification_attempt(
    jsonb_build_object('user_id', '00000000-0000-0000-0000-000000000e01', 'valid', ok)) ->> 'decision'
$$;
create function pg_temp.fail(n int) returns text language plpgsql as $$
declare d text;
begin
  for i in 1..n loop d := pg_temp.attempt(false); end loop;
  return d;
end $$;

select is(pg_temp.attempt(true), 'continue', 'a correct password is accepted');
select is(pg_temp.fail(9), 'continue', 'nine wrong passwords are just wrong passwords');
select is(pg_temp.attempt(false), 'reject', 'the tenth locks the account');
select is(pg_temp.attempt(true), 'reject', 'even the right password is refused while locked');
select ok((select locked_until - clock_timestamp() between interval '50 seconds' and interval '60 seconds' from public.login_attempts where user_id = '00000000-0000-0000-0000-000000000e01'), 'first lock lasts about a minute');
select is((select count(*)::int from public.audit_log where action = 'login_locked'), 1, 'the lock is audited once');
select is((select count(*)::int from public.audit_log where action = 'login_failed'), 10, 'failures are audited; attempts during a lock are not counted');

-- back-off doubles
update public.login_attempts set locked_until = now() - interval '1 second';
select is(pg_temp.fail(10), 'reject', 'ten more lock it again');
select ok((select locked_until - clock_timestamp() between interval '110 seconds' and interval '120 seconds' from public.login_attempts where user_id = '00000000-0000-0000-0000-000000000e01'), 'second lock is twice as long');

-- old failures age out, success clears the record
update public.login_attempts set locked_until = null, failures = 9, window_started = now() - interval '16 minutes';
select is(pg_temp.attempt(false), 'continue', 'failures older than 15 minutes no longer count');
select is(pg_temp.attempt(true), 'continue', 'success is accepted');
select is((select count(*)::int from public.login_attempts where user_id = '00000000-0000-0000-0000-000000000e01'), 0, 'and clears the counters');

-- password reset lifts a lock
select pg_temp.fail(10);
select public.revoke_user_access('00000000-0000-0000-0000-000000000e01') \gset
select is((select count(*)::int from public.login_attempts where user_id = '00000000-0000-0000-0000-000000000e01'), 0, 'a password reset clears the lock');

-- only the auth server can use it
select ok(has_function_privilege('supabase_auth_admin', 'public.password_verification_attempt(jsonb)', 'execute'), 'auth admin can execute');
select ok(not has_function_privilege('authenticated', 'public.password_verification_attempt(jsonb)', 'execute'), 'authenticated cannot execute');
select ok(not has_table_privilege('authenticated', 'public.login_attempts', 'select, insert, update, delete'), 'no client access to the counters');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.login_attempts'::regclass), 'RLS forced');

select * from finish();
rollback;
