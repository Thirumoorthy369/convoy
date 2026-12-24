-- P1-32: per-account lockout after repeated wrong passwords, with doubling back-off (1 min .. 1 h).
-- Runs as the "password verification attempt" auth hook. NOTE: hosted Supabase offers that hook only
-- on Team/Enterprise plans (D-031); elsewhere the auth server's per-IP limits and CAPTCHA apply.
-- The refusal uses the wording of a wrong password, so it does not reveal that an account exists.

create table public.login_attempts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  failures integer not null default 0,
  window_started timestamptz not null default now(),
  locked_until timestamptz,
  lock_count integer not null default 0
);
alter table public.login_attempts enable row level security;
alter table public.login_attempts force row level security;
revoke all on table public.login_attempts from anon, authenticated;

grant select, insert, update, delete on public.login_attempts to supabase_auth_admin;
create policy login_attempts_auth_admin on public.login_attempts
  for all to supabase_auth_admin using (true) with check (true);
grant insert on public.audit_log to supabase_auth_admin;
create policy audit_log_auth_admin_insert on public.audit_log
  for insert to supabase_auth_admin with check (true);

create function public.password_verification_attempt(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_user uuid := (event ->> 'user_id')::uuid;
  v_valid boolean := coalesce((event ->> 'valid')::boolean, false);
  v_row public.login_attempts%rowtype;
  v_now timestamptz;
  v_accept constant jsonb := jsonb_build_object('decision', 'continue');
  v_reject constant jsonb := jsonb_build_object(
    'decision', 'reject', 'message', 'Invalid login credentials', 'should_logout_user', false);
begin
  perform pg_advisory_xact_lock(hashtextextended('login:' || v_user::text, 0));
  v_now := clock_timestamp();
  select * into v_row from public.login_attempts a where a.user_id = v_user;

  if v_row.locked_until is not null and v_row.locked_until > v_now then
    return v_reject;
  end if;
  if v_valid then
    delete from public.login_attempts a where a.user_id = v_user;
    return v_accept;
  end if;

  if v_row.user_id is null or v_row.window_started < v_now - interval '15 minutes' then
    v_row.failures := 0;
    v_row.window_started := v_now;
  end if;
  v_row.user_id := v_user;
  v_row.failures := v_row.failures + 1;
  v_row.lock_count := coalesce(v_row.lock_count, 0);
  v_row.locked_until := null;
  if v_row.failures >= 10 then
    v_row.lock_count := v_row.lock_count + 1;
    v_row.locked_until := v_now + make_interval(secs => least(60 * power(2, v_row.lock_count - 1), 3600));
    v_row.failures := 0;
    insert into public.audit_log (actor, action) values (v_user, 'login_locked');
  end if;

  insert into public.login_attempts as a (user_id, failures, window_started, locked_until, lock_count)
  values (v_row.user_id, v_row.failures, v_row.window_started, v_row.locked_until, v_row.lock_count)
  on conflict (user_id) do update
    set failures = excluded.failures, window_started = excluded.window_started,
        locked_until = excluded.locked_until, lock_count = excluded.lock_count;
  insert into public.audit_log (actor, action) values (v_user, 'login_failed');

  return case when v_row.locked_until is null then v_accept else v_reject end;
end $$;
revoke execute on function public.password_verification_attempt(jsonb) from public, anon, authenticated;
grant execute on function public.password_verification_attempt(jsonb) to supabase_auth_admin;

-- A password reset also lifts any lock.
create or replace function public.revoke_user_access(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.session_2fa set revoked_at = clock_timestamp() where user_id = p_user and revoked_at is null;
  update public.trusted_devices set revoked_at = clock_timestamp() where user_id = p_user and revoked_at is null;
  delete from public.login_attempts where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;
