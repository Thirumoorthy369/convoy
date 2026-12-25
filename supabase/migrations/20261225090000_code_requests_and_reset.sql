-- F-014: a public (sign-up, reset) code now belongs to the request that asked for it. Guessing needs
-- that request's id, and a newer request by someone else no longer cancels it. A resend keeps the id
-- and replaces only its own earlier code. Signed-in codes keep the old rule: one live code per user
-- and purpose.
alter table public.otp_challenges add column request_id uuid;
drop index public.otp_challenges_one_live;
create unique index otp_challenges_one_live on public.otp_challenges (user_id, purpose)
  where consumed_at is null and purpose not in ('signup', 'reset');
create unique index otp_challenges_one_live_per_request
  on public.otp_challenges (user_id, purpose, request_id)
  where consumed_at is null and purpose in ('signup', 'reset');

drop function public.otp_create_challenge(uuid, uuid, text, bytea, inet);
create function public.otp_create_challenge(
  p_id uuid, p_user uuid, p_purpose text, p_code_hash bytea, p_ip inet, p_request uuid default null)
returns table (retry_after integer, limited boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_allowed boolean;
  v_retry integer;
  v_now timestamptz;
  v_last_created timestamptz;
  v_last_consumed timestamptz;
  v_wait integer;
  v_public constant boolean := p_purpose in ('signup', 'reset');
begin
  perform pg_advisory_xact_lock(hashtextextended('otp:' || p_user::text || ':' || p_purpose, 0));
  v_now := clock_timestamp();
  select c.created_at, c.consumed_at into v_last_created, v_last_consumed
    from public.otp_challenges c
   where c.user_id = p_user and c.purpose = p_purpose
   order by c.created_at desc limit 1;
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
    from public.rate_limit_hit(
      'otp_send:' || case when v_public then 'public' else 'acct' end || ':' || p_user::text, 5, 3600) h;
  if not v_allowed then
    retry_after := v_retry;
    limited := true;
    return next;
    return;
  end if;
  update public.otp_challenges c set consumed_at = v_now
   where c.user_id = p_user and c.purpose = p_purpose and c.consumed_at is null
     and (not v_public or c.request_id is not distinct from p_request);
  insert into public.otp_challenges (id, user_id, purpose, code_hash, expires_at, ip, created_at, request_id)
  values (p_id, p_user, p_purpose, p_code_hash, v_now + interval '10 minutes', p_ip, v_now, p_request);
  retry_after := 0;
  limited := false;
  return next;
end $$;

drop function public.otp_register_attempt(uuid, text);
create function public.otp_register_attempt(p_user uuid, p_purpose text, p_request uuid default null)
returns table (challenge_id uuid, code_hash bytea, attempts integer, max_attempts integer)
language sql security definer set search_path = '' as $$
  update public.otp_challenges c set attempts = c.attempts + 1
   where c.user_id = p_user and c.purpose = p_purpose
     -- a public code is only ever found through the id of the request that asked for it
     and (case when p_purpose in ('signup', 'reset') then c.request_id = p_request else p_request is null end)
     and c.consumed_at is null and c.locked_at is null
     and c.expires_at > clock_timestamp() and c.attempts < c.max_attempts
  returning c.id, c.code_hash, c.attempts::integer, c.max_attempts::integer
$$;

-- Once one public code is used, the others still waiting for the same thing are useless.
create function public.otp_retire(p_user uuid, p_purpose text) returns void
language sql security definer set search_path = '' as $$
  update public.otp_challenges c set consumed_at = clock_timestamp()
   where c.user_id = p_user and c.purpose = p_purpose and c.consumed_at is null
$$;

-- F-017: the grant and the change happen in one transaction, so no other session can ever see, or
-- spend, the grant. Server only; the password is already validated by the caller.
create function public.apply_password_reset(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.password_change_grants (user_id, expires_at)
  values (p_user, clock_timestamp() + interval '60 seconds')
  on conflict (user_id) do update set expires_at = excluded.expires_at;
  -- bcrypt cost 10, the format Supabase Auth itself writes
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
         updated_at = clock_timestamp()
   where id = p_user and email_confirmed_at is not null;
  delete from public.password_change_grants where user_id = p_user;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.otp_create_challenge(uuid,uuid,text,bytea,inet,uuid)',
    'public.otp_register_attempt(uuid,text,uuid)',
    'public.otp_retire(uuid,text)',
    'public.apply_password_reset(uuid,text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
