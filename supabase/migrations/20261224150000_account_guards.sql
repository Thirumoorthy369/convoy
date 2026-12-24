-- F-010 (High, found by independent review): a PKCE email change saves the new address without ever
-- issuing a session, so the token hook never ran. A stolen password plus one click on the link in the
-- old mailbox (a mail scanner is enough) moved the account, and its sign-in codes, to the attacker.
-- A confirmed address now changes only after the server has said so.
create table public.email_change_grants (
  user_id uuid primary key references auth.users (id) on delete cascade,
  new_email text not null,
  expires_at timestamptz not null
);
alter table public.email_change_grants enable row level security;
alter table public.email_change_grants force row level security;
revoke all on table public.email_change_grants from anon, authenticated;

create function public.allow_email_change(p_user uuid, p_email text) returns void
language sql security definer set search_path = '' as $$
  insert into public.email_change_grants as g (user_id, new_email, expires_at)
  values (p_user, lower(p_email), clock_timestamp() + interval '60 seconds')
  on conflict (user_id) do update set new_email = excluded.new_email, expires_at = excluded.expires_at
$$;
revoke execute on function public.allow_email_change(uuid, text) from public, anon, authenticated;
grant execute on function public.allow_email_change(uuid, text) to service_role;

create function public.guard_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email and old.email_confirmed_at is not null then
    delete from public.email_change_grants g
     where g.user_id = old.id and g.new_email = lower(new.email) and g.expires_at > clock_timestamp();
    if not found then
      -- refusing (not silently reverting) also rolls back the identity row Auth updates alongside
      raise exception 'EMAIL_CHANGE_NOT_ALLOWED';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_email_change() from public, anon, authenticated;
create trigger guard_email_change before update on auth.users
  for each row execute function public.guard_email_change();

-- Invite codes die with their maker's right to make them (removed, banned, left or demoted).
create function public.revoke_invites_of_former_leader() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state <> 'active' or (old.role <> 'member' and new.role = 'member') then
    update public.invites i set revoked_at = now()
     where i.trip_id = new.trip_id and i.created_by = new.user_id and i.revoked_at is null;
  end if;
  return null;
end $$;
revoke execute on function public.revoke_invites_of_former_leader() from public, anon, authenticated;
create trigger revoke_invites_of_former_leader after update of role, state on public.trip_members
  for each row execute function public.revoke_invites_of_former_leader();

-- btrim() ignores spaces, so a leader could pad a name by megabytes and every rider would download it.
alter table public.trips add constraint trips_name_length check (char_length(name) <= 60);

-- Codes requested without signing in (sign-up, reset) no longer use up the signed-in user's allowance,
-- so a stranger who knows an address cannot stop its owner's sign-in codes.
create or replace function public.otp_create_challenge(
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
  v_bucket constant text := case when p_purpose in ('signup', 'reset') then 'public' else 'acct' end;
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
    from public.rate_limit_hit('otp_send:' || v_bucket || ':' || p_user::text, 5, 3600) h;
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
