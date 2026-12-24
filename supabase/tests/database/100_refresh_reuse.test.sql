-- AUTH-15: when refresh-token reuse revokes a session's whole token family, its second factor goes too.
begin;
select plan(3);

insert into auth.users (id, aud, role, email) values ('00000000-0000-0000-0000-000000000f01', 'authenticated', 'authenticated', 'r@test.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000f01');
insert into public.session_2fa (session_id, user_id) values ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000f01');
insert into auth.refresh_tokens (token, user_id, revoked, session_id) values
  ('t-one', '00000000-0000-0000-0000-000000000f01', false, '00000000-0000-0000-0000-000000000f02');

create function pg_temp.revoked() returns boolean language sql as $$
  select revoked_at is not null from public.session_2fa where session_id = '00000000-0000-0000-0000-000000000f02'
$$;

-- normal rotation: old revoked and new issued in one transaction
update auth.refresh_tokens set revoked = true where token = 't-one';
insert into auth.refresh_tokens (token, user_id, revoked, session_id) values
  ('t-two', '00000000-0000-0000-0000-000000000f01', false, '00000000-0000-0000-0000-000000000f02');
set constraints all immediate;
select is(pg_temp.revoked(), false, 'rotation keeps the second factor');

-- family revocation: nothing usable is left
set constraints all deferred;
update auth.refresh_tokens set revoked = true where session_id = '00000000-0000-0000-0000-000000000f02';
set constraints all immediate;
select is(pg_temp.revoked(), true, 'revoking every token revokes the second factor');
select ok(not has_function_privilege('authenticated', 'public.revoke_2fa_on_token_family_revoked()', 'execute'), 'trigger function is not callable');

select * from finish();
rollback;
