-- F-004: a confirmed user's password changes only when server code granted it (after an emailed code).
-- A password-only session calling the auth server directly must not be able to change it.
begin;
select plan(11);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000a11', 'authenticated', 'authenticated', 'c@test.invalid', 'hash-1', now()),
  ('00000000-0000-0000-0000-000000000a12', 'authenticated', 'authenticated', 'u@test.invalid', 'hash-1', null);

create function pg_temp.pwd(uid text) returns text language sql as $$
  select encrypted_password::text from auth.users where id = uid::uuid
$$;

update auth.users set encrypted_password = 'hash-2' where id = '00000000-0000-0000-0000-000000000a11';
select is(pg_temp.pwd('00000000-0000-0000-0000-000000000a11'), 'hash-1', 'without a grant the old password is kept');
select is((select count(*)::int from public.audit_log where action = 'password_change_blocked'
  and actor = '00000000-0000-0000-0000-000000000a11'), 1, 'the blocked change is audited');

update auth.users set encrypted_password = 'hash-2' where id = '00000000-0000-0000-0000-000000000a12';
select is(pg_temp.pwd('00000000-0000-0000-0000-000000000a12'), 'hash-2', 'an unconfirmed account (sign-up retry) can still set it');

insert into public.password_change_grants (user_id, expires_at)
  values ('00000000-0000-0000-0000-000000000a11', now() + interval '5 minutes');
update auth.users set encrypted_password = 'hash-3' where id = '00000000-0000-0000-0000-000000000a11';
select is(pg_temp.pwd('00000000-0000-0000-0000-000000000a11'), 'hash-3', 'with a grant the password changes');
update auth.users set encrypted_password = 'hash-4' where id = '00000000-0000-0000-0000-000000000a11';
select is(pg_temp.pwd('00000000-0000-0000-0000-000000000a11'), 'hash-3', 'a grant works only once');

insert into public.password_change_grants (user_id, expires_at)
  values ('00000000-0000-0000-0000-000000000a11', now() - interval '1 second');
update auth.users set encrypted_password = 'hash-5' where id = '00000000-0000-0000-0000-000000000a11';
select is(pg_temp.pwd('00000000-0000-0000-0000-000000000a11'), 'hash-3', 'an expired grant is ignored');

update auth.users set raw_user_meta_data = '{"x":1}' where id = '00000000-0000-0000-0000-000000000a11';
select is((select raw_user_meta_data ->> 'x' from auth.users where id = '00000000-0000-0000-0000-000000000a11'), '1', 'other updates are untouched');

select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.password_change_grants'::regclass), 'grants table has RLS forced');
select ok(not has_table_privilege('authenticated', 'public.password_change_grants', 'select, insert, update, delete'), 'authenticated has no access to grants');
select ok(not has_table_privilege('anon', 'public.password_change_grants', 'select, insert, update, delete'), 'anon has no access to grants');
select ok(not has_function_privilege('authenticated', 'public.guard_password_change()', 'execute'), 'the trigger function cannot be called directly');

select * from finish();
rollback;
