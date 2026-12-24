-- P1-02: server-only security tables (docs/06 §5). RLS enabled + forced, NO client policies and NO
-- client privileges: only Edge Functions (service role) and SECURITY DEFINER functions touch them.

create table public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  purpose text not null check (purpose in ('signup', 'login', 'reset', 'delete', 'email_change', 'export')),
  code_hash bytea not null,                       -- HMAC-SHA256(pepper, id:user:purpose:code); never the code
  attempts smallint not null default 0,
  max_attempts smallint not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  locked_at timestamptz,
  ip inet,
  created_at timestamptz not null default now()
);
create index otp_challenges_user_idx on public.otp_challenges (user_id, created_at desc);

create table public.session_2fa (
  session_id uuid primary key,                    -- auth.sessions.id, the JWT session_id claim
  user_id uuid not null,
  verified_at timestamptz not null default now(),
  method text not null default 'email_otp',
  revoked_at timestamptz
);
create index session_2fa_user_idx on public.session_2fa (user_id);

create table public.trusted_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash bytea not null unique,               -- SHA-256 of the 256-bit device token; raw token only on the device
  label text,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index trusted_devices_user_idx on public.trusted_devices (user_id);

create table public.rate_limits (
  key text not null,                              -- e.g. 'otp_send:acct:<id>' or 'otp_send:ip:<hash>'
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

do $$
declare t text;
begin
  foreach t in array array['otp_challenges', 'session_2fa', 'trusted_devices', 'rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;
