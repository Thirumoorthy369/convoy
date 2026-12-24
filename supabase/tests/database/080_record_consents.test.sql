-- P1-26: record_consents() stores acceptance of the current versions for a 2FA-verified user only.
begin;
select plan(7);

insert into auth.users (id, aud, role, email) values ('00000000-0000-0000-0000-000000000d01', 'authenticated', 'authenticated', 'c@test.invalid');
insert into public.session_2fa (session_id, user_id) values ('00000000-0000-0000-0000-000000000d02', '00000000-0000-0000-0000-000000000d01');

select ok(not has_function_privilege('anon', 'public.record_consents(text,text)', 'execute'), 'anon cannot execute');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000d01","role":"authenticated","twofa":false,"session_id":"00000000-0000-0000-0000-000000000d02"}', true);
set local role authenticated;
select throws_ok($$ select public.record_consents('1.0', '1.0') $$, '42501', null, 'needs the second factor');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000d01","role":"authenticated","twofa":true,"session_id":"00000000-0000-0000-0000-000000000d02"}', true);
set local role authenticated;
select throws_ok($$ select public.record_consents('0.9', '1.0') $$, '22023', null, 'an old version is refused');
select lives_ok($$ select public.record_consents('1.0', '1.0') $$, 'current versions are accepted');
select lives_ok($$ select public.record_consents('1.0', '1.0') $$, 'accepting twice is harmless');
select is((select count(*)::int from public.consents), 2, 'one row per document');
reset role;
select is((select count(distinct user_id)::int from public.consents where user_id = '00000000-0000-0000-0000-000000000d01'), 1, 'recorded for the caller only');

select * from finish();
rollback;
