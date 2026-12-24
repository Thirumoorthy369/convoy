-- P1-13 (+ F-005): password-reset grants, trusted devices, account lookup for the OTP functions, and
-- revoking the second factor on sign-out. Server only; nothing here is callable by clients.

alter table public.trusted_devices add column single_use boolean not null default false;

-- Proof that the caller verified the reset code. Distinct from password_change_grants, which exists
-- only for the instant of the change, so a live reset grant cannot be used by another session.
create table public.reset_grants (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash bytea not null,
  expires_at timestamptz not null
);
alter table public.reset_grants enable row level security;
alter table public.reset_grants force row level security;
revoke all on table public.reset_grants from anon, authenticated;

create function public.auth_user_by_email(p_email text)
returns table (id uuid, confirmed boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email_confirmed_at is not null
    from auth.users u
   where lower(u.email) = lower(p_email) and u.deleted_at is null
   limit 1
$$;

-- Used to confirm that a password change really took effect.
create function public.password_matches(p_user uuid, p_password text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
     where u.id = p_user and u.encrypted_password = extensions.crypt(p_password, u.encrypted_password))
$$;

create function public.consume_reset_grant(p_user uuid, p_hash bytea) returns boolean
language sql security definer set search_path = '' as $$
  with used as (
    delete from public.reset_grants g
     where g.user_id = p_user and g.token_hash = p_hash and g.expires_at > clock_timestamp()
    returning 1)
  select exists (select 1 from used)
$$;

-- AUTH-17/18: bound to the user, unexpired, unrevoked. One-time grants are spent atomically.
create function public.redeem_trusted_device(p_user uuid, p_hash bytea) returns boolean
language sql security definer set search_path = '' as $$
  with used as (
    update public.trusted_devices d
       set last_used_at = clock_timestamp(),
           revoked_at = case when d.single_use then clock_timestamp() end
     where d.user_id = p_user and d.token_hash = p_hash
       and d.revoked_at is null and d.expires_at > clock_timestamp()
    returning 1)
  select exists (select 1 from used)
$$;

-- AUTH-16: sign the user out everywhere and forget trusted devices.
create function public.revoke_user_access(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.session_2fa set revoked_at = clock_timestamp() where user_id = p_user and revoked_at is null;
  update public.trusted_devices set revoked_at = clock_timestamp() where user_id = p_user and revoked_at is null;
  delete from auth.sessions where user_id = p_user;
end $$;

-- F-005 / AUTH-21: sign-out (or any session removal) revokes that session's second factor at once.
create function public.revoke_2fa_on_session_end() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.session_2fa set revoked_at = clock_timestamp()
   where session_id = old.id and revoked_at is null;
  return old;
end $$;
revoke execute on function public.revoke_2fa_on_session_end() from public, anon, authenticated;
create trigger revoke_2fa_on_session_end after delete on auth.sessions
  for each row execute function public.revoke_2fa_on_session_end();

do $$
declare f text;
begin
  foreach f in array array[
    'public.auth_user_by_email(text)',
    'public.password_matches(uuid,text)',
    'public.consume_reset_grant(uuid,bytea)',
    'public.redeem_trusted_device(uuid,bytea)',
    'public.revoke_user_access(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
