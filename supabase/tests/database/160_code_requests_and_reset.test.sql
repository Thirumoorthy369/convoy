-- F-014: a public code belongs to the request that asked for it. F-017: the reset changes the
-- password in one transaction and leaves no grant behind.
begin;
select plan(20);

select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
  from unnest(array['anon', 'authenticated']) r,
       unnest(array[
         'public.otp_create_challenge(uuid,uuid,text,bytea,inet,uuid)',
         'public.otp_register_attempt(uuid,text,uuid)',
         'public.otp_retire(uuid,text)',
         'public.apply_password_reset(uuid,text)']) f;

-- two reset codes can wait side by side: the second request does not cancel the first
select public.otp_create_challenge('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000c10', 'reset', '\x01', null, '00000000-0000-0000-0000-000000000d01') \gset
update public.otp_challenges set created_at = created_at - interval '61 seconds' where id = '00000000-0000-0000-0000-000000000c01';
select public.otp_create_challenge('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000c10', 'reset', '\x02', null, '00000000-0000-0000-0000-000000000d02') \gset
select is((select count(*)::int from public.otp_challenges where user_id = '00000000-0000-0000-0000-000000000c10' and consumed_at is null), 2,
  'a newer reset request leaves the older code alive');

select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-000000000c10', 'reset')), 0,
  'a public code cannot be guessed without the request id');
select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-000000000c10', 'reset', gen_random_uuid())), 0,
  'nor with a made-up one');
select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-000000000c11', 'reset', '00000000-0000-0000-0000-000000000d01')), 0,
  'nor for another account');
select is((select sum(attempts)::int from public.otp_challenges where user_id = '00000000-0000-0000-0000-000000000c10'), 0,
  'none of those guesses used up an attempt');
select is((select challenge_id from public.otp_register_attempt('00000000-0000-0000-0000-000000000c10', 'reset', '00000000-0000-0000-0000-000000000d01')),
  '00000000-0000-0000-0000-000000000c01'::uuid, 'the request id finds its own code');

-- a resend of the same request replaces that request's code and leaves the others alone
update public.otp_challenges set created_at = created_at - interval '61 seconds' where user_id = '00000000-0000-0000-0000-000000000c10';
select public.otp_create_challenge('00000000-0000-0000-0000-000000000c03', '00000000-0000-0000-0000-000000000c10', 'reset', '\x03', null, '00000000-0000-0000-0000-000000000d01') \gset
select is((select array_agg(id order by id) from public.otp_challenges where user_id = '00000000-0000-0000-0000-000000000c10' and consumed_at is null),
  array['00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000c03']::uuid[],
  'a resend replaces only its own request''s code');

select public.otp_retire('00000000-0000-0000-0000-000000000c10', 'reset') \gset
select is((select count(*)::int from public.otp_challenges where user_id = '00000000-0000-0000-0000-000000000c10' and consumed_at is null), 0,
  'using one code spends the rest');

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000c21', 'authenticated', 'authenticated', 'r@test.invalid', 'hash-1', now()),
  ('00000000-0000-0000-0000-000000000c22', 'authenticated', 'authenticated', 'n@test.invalid', 'hash-1', null);

select public.apply_password_reset('00000000-0000-0000-0000-000000000c21', 'a new long passphrase') \gset
select is(public.password_matches('00000000-0000-0000-0000-000000000c21', 'a new long passphrase'), true, 'the new password works');
select ok((select encrypted_password like '$2a$10$%' from auth.users where id = '00000000-0000-0000-0000-000000000c21'),
  'stored as bcrypt, like the auth server does');
select is((select count(*)::int from public.password_change_grants where user_id = '00000000-0000-0000-0000-000000000c21'), 0,
  'no grant is left for anyone else to spend');

select public.apply_password_reset('00000000-0000-0000-0000-000000000c22', 'a new long passphrase') \gset
select is((select encrypted_password::text from auth.users where id = '00000000-0000-0000-0000-000000000c22'), 'hash-1',
  'an unconfirmed account is not reset');

select * from finish();
rollback;
