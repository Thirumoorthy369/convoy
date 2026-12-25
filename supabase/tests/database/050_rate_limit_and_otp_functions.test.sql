-- P1-06 / P1-07: rate_limit_hit() and the OTP challenge functions (docs/02 §3.1, 05 §5, 09 §8.3).
-- Parallel-request behaviour is proven separately in __tests__/integration (pgTAP has one session).
begin;
select plan(34);

-- privileges: server side only
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
  from unnest(array['anon', 'authenticated']) r,
       unnest(array[
         'public.rate_limit_hit(text,integer,integer)',
         'public.otp_create_challenge(uuid,uuid,text,bytea,inet,uuid)',
         'public.otp_register_attempt(uuid,text,uuid)',
         'public.otp_consume(uuid)',
         'public.otp_lock(uuid)']) f;

-- rate_limit_hit: sliding window -----------------------------------------------------------------
select is((select allowed from public.rate_limit_hit('t:a', 2, 3600)), true, 'hit 1 of 2 allowed');
select is((select allowed from public.rate_limit_hit('t:a', 2, 3600)), true, 'hit 2 of 2 allowed');
select is((select allowed from public.rate_limit_hit('t:a', 2, 3600)), false, 'hit 3 rejected');
select ok((select retry_after between 3500 and 3600 from public.rate_limit_hit('t:a', 2, 3600)), 'retry_after counts down the window');
select is((select count(*)::int from public.rate_limits where key = 't:a'), 2, 'rejected hits are not recorded');
select is((select allowed from public.rate_limit_hit('t:b', 2, 3600)), true, 'keys are independent');
update public.rate_limits set window_start = window_start - interval '2 hours' where key = 't:a';
select is((select allowed from public.rate_limit_hit('t:a', 2, 3600)), true, 'hits older than the window no longer count');

-- otp_create_challenge: cooldown, single live challenge ---------------------------------------------
select is((select retry_after from public.otp_create_challenge('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000f1', 'login', '\x01', null)),
  0, 'first challenge is created');
select ok((select expires_at - created_at = interval '10 minutes' from public.otp_challenges where id = '00000000-0000-0000-0000-00000000f001'), 'TTL is 10 minutes');
select ok((select retry_after from public.otp_create_challenge('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000f1', 'login', '\x02', null)) between 1 and 60,
  'second send within 60 s is refused with the seconds left');
update public.otp_challenges set created_at = created_at - interval '61 seconds' where id = '00000000-0000-0000-0000-00000000f001';
select is((select retry_after from public.otp_create_challenge('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000f1', 'login', '\x02', null)),
  0, 'allowed again after the cooldown');
select ok((select consumed_at is not null from public.otp_challenges where id = '00000000-0000-0000-0000-00000000f001'), 'older challenge is invalidated (AUTH-12)');

-- otp_register_attempt: atomic counter, max 5, bound to user + purpose --------------------------------
select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-0000000000f9', 'login')), 0, 'wrong user gets nothing (AUTH-09)');
select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-0000000000f1', 'delete')), 0, 'wrong purpose gets nothing');
select is((select attempts::int from public.otp_register_attempt('00000000-0000-0000-0000-0000000000f1', 'login')), 1, 'attempt 1 counted');
do $$
begin
  for i in 2..5 loop
    perform public.otp_register_attempt('00000000-0000-0000-0000-0000000000f1', 'login');
  end loop;
end $$;
select is((select attempts::int from public.otp_challenges where id = '00000000-0000-0000-0000-00000000f002'), 5, 'five guesses are counted');
select is((select count(*)::int from public.otp_register_attempt('00000000-0000-0000-0000-0000000000f1', 'login')), 0, 'a 6th attempt is refused (AUTH-06/14)');

-- consume: single use (AUTH-08), not after lock or expiry (AUTH-07) ------------------------------------
select is(public.otp_consume('00000000-0000-0000-0000-00000000f002'), true, 'consume succeeds once');
select is(public.otp_consume('00000000-0000-0000-0000-00000000f002'), false, 'second consume fails');

-- locked or expired challenges can never be consumed
select public.otp_create_challenge('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000f3', 'login', decode('03','hex'), null) \gset
select public.otp_lock('00000000-0000-0000-0000-00000000f003') \gset
select is(public.otp_consume('00000000-0000-0000-0000-00000000f003'), false, 'locked challenge cannot be consumed');
insert into public.otp_challenges (id, user_id, purpose, code_hash, expires_at)
  values ('00000000-0000-0000-0000-00000000f004', '00000000-0000-0000-0000-0000000000f4', 'login', decode('04','hex'), now() - interval '1 second');
select is(public.otp_consume('00000000-0000-0000-0000-00000000f004'), false, 'expired challenge cannot be consumed (AUTH-07)');

-- account limit: the 6th send within an hour is refused (AUTH-11)
do $$
begin
  for i in 1..5 loop
    perform public.otp_create_challenge(gen_random_uuid(), '00000000-0000-0000-0000-0000000000f5', 'login', decode('05', 'hex'), null);
    update public.otp_challenges set consumed_at = now() where user_id = '00000000-0000-0000-0000-0000000000f5' and consumed_at is null;
  end loop;
end $$;
select is((select count(*)::int from public.otp_challenges where user_id = '00000000-0000-0000-0000-0000000000f5'), 5, 'five sends within the hour succeed');
select is((select limited from public.otp_create_challenge(gen_random_uuid(), '00000000-0000-0000-0000-0000000000f5', 'login', decode('05', 'hex'), null)), true, 'the 6th send is rate limited');
select is((select count(*)::int from public.otp_challenges where user_id = '00000000-0000-0000-0000-0000000000f5'), 5, 'a limited send creates no challenge');

select * from finish();
rollback;
