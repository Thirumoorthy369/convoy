-- P1-06 / P1-07: atomic rate limiting and OTP challenge handling (docs/02 §3.1, 09 §8.3, 08 §6).
-- All are SECURITY DEFINER and callable by the service role (Edge Functions) only.

-- Sliding-window limit: one row per accepted hit; a per-key advisory lock makes check+insert atomic.
-- Rejected hits are not recorded, so waiting out the window always works.
create function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz;
  v_count bigint;
  v_oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('rl:' || p_key, 0));
  v_now := clock_timestamp();

  select coalesce(sum(r.count), 0), min(r.window_start) into v_count, v_oldest
    from public.rate_limits r
   where r.key = p_key and r.window_start > v_now - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    allowed := false;
    retry_after := greatest(1, ceil(extract(epoch from
      (v_oldest + make_interval(secs => p_window_seconds) - v_now)))::integer);
    return next;
    return;
  end if;

  insert into public.rate_limits as r (key, window_start, count) values (p_key, v_now, 1)
  on conflict (key, window_start) do update set count = r.count + 1;
  allowed := true;
  retry_after := 0;
  return next;
end $$;

-- At most one unconsumed challenge per user and purpose (AUTH-12).
create unique index otp_challenges_one_live on public.otp_challenges (user_id, purpose)
  where consumed_at is null;

-- Creates a challenge unless the 60 s resend cooldown or the 5-per-hour account limit applies.
-- retry_after = 0 means created; limited tells the hourly limit apart from the cooldown.
-- The limit is charged only here, after the cooldown check, so refused resends cost nothing.
create function public.otp_create_challenge(
  p_id uuid, p_user uuid, p_purpose text, p_code_hash bytea, p_ip inet)
returns table (retry_after integer, limited boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_allowed boolean;
  v_retry integer;
  v_now timestamptz;
  v_last_created timestamptz;
  v_last_consumed timestamptz;
  v_wait integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('otp:' || p_user::text || ':' || p_purpose, 0));
  v_now := clock_timestamp();

  select c.created_at, c.consumed_at into v_last_created, v_last_consumed
    from public.otp_challenges c
   where c.user_id = p_user and c.purpose = p_purpose
   order by c.created_at desc limit 1;

  -- A consumed latest challenge (verified, or the email failed to send) has no cooldown.
  if v_last_created is not null and v_last_consumed is null then
    v_wait := ceil(extract(epoch from (v_last_created + interval '60 seconds' - v_now)))::integer;
    if v_wait > 0 then
      retry_after := v_wait;
      limited := false;
      return next;
      return;
    end if;
  end if;

  select h.allowed, h.retry_after into v_allowed, v_retry
    from public.rate_limit_hit('otp_send:acct:' || p_user::text, 5, 3600) h;
  if not v_allowed then
    retry_after := v_retry;
    limited := true;
    return next;
    return;
  end if;

  update public.otp_challenges c set consumed_at = v_now
   where c.user_id = p_user and c.purpose = p_purpose and c.consumed_at is null;

  insert into public.otp_challenges (id, user_id, purpose, code_hash, expires_at, ip, created_at)
  values (p_id, p_user, p_purpose, p_code_hash, v_now + interval '10 minutes', p_ip, v_now);
  retry_after := 0;
  limited := false;
  return next;
end $$;

-- Counts one guess BEFORE the code is compared, in a single UPDATE, so parallel guesses cannot
-- exceed max_attempts. No row back means: nothing live to guess (unknown, used, locked, expired, spent).
create function public.otp_register_attempt(p_user uuid, p_purpose text)
returns table (challenge_id uuid, code_hash bytea, attempts integer, max_attempts integer)
language sql security definer set search_path = '' as $$
  update public.otp_challenges c set attempts = c.attempts + 1
   where c.user_id = p_user and c.purpose = p_purpose
     and c.consumed_at is null and c.locked_at is null
     and c.expires_at > clock_timestamp() and c.attempts < c.max_attempts
  returning c.id, c.code_hash, c.attempts::integer, c.max_attempts::integer
$$;

-- Single use (AUTH-08): true for exactly one caller.
create function public.otp_consume(p_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  with used as (
    update public.otp_challenges c set consumed_at = clock_timestamp()
     where c.id = p_id and c.consumed_at is null and c.locked_at is null
       and c.expires_at > clock_timestamp()
    returning 1)
  select exists (select 1 from used)
$$;

create function public.otp_lock(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.otp_challenges c set locked_at = clock_timestamp()
   where c.id = p_id and c.locked_at is null
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.rate_limit_hit(text,integer,integer)',
    'public.otp_create_challenge(uuid,uuid,text,bytea,inet)',
    'public.otp_register_attempt(uuid,text)',
    'public.otp_consume(uuid)',
    'public.otp_lock(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
