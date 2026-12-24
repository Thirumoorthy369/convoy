# 06 — Schema Design: Convoy (Postgres + PostGIS on Supabase)

Conventions: `snake_case`, UUID PKs (`gen_random_uuid()`), `timestamptz` everywhere (UTC), `created_at/updated_at` defaults, RLS **enabled on every table in `public`**, no table without a policy review, no `service_role` key on devices.

## 1. Extensions
```sql
create extension if not exists postgis;
create extension if not exists pgcrypto;
create extension if not exists pg_cron;
create extension if not exists pg_net;
```

## 2. ER overview
```mermaid
erDiagram
  profiles ||--o{ trip_members : joins
  trips ||--o{ trip_members : has
  trips ||--o{ invites : has
  trips ||--o{ rally_points : has
  trips ||--o{ location_breadcrumbs : records
  trips ||--|| location_latest : latest
  trips ||--o{ alerts : raises
  trips ||--o{ sos_events : raises
  profiles ||--o{ device_tokens : owns
  profiles ||--o{ trusted_devices : trusts
  profiles ||--o{ consents : accepts
  profiles ||--o{ audit_log : acts
```

## 3. Core tables

```sql
create type trip_status as enum ('planned','active','ended','archived');
create type member_role as enum ('owner','co_leader','member');
create type member_state as enum ('active','left','removed','banned');
create type alert_kind as enum ('falling_behind','signal_lost','sos','rally_arrived');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  avatar_path text,
  vehicle_label text check (char_length(vehicle_label) <= 40),
  emergency_contact_name text check (char_length(emergency_contact_name) <= 60),
  emergency_contact_phone text check (emergency_contact_phone ~ '^\+?[0-9 ]{7,15}$'),
  theme_pref text default 'system' check (theme_pref in ('light','dark','system')),
  ghost_mode boolean not null default false,
  precision_mode text not null default 'exact' check (precision_mode in ('exact','approx')),
  breadcrumb_retention_days int not null default 30 check (breadcrumb_retention_days in (0,7,30)),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null check (char_length(name) between 3 and 60),
  destination geography(Point,4326),
  destination_label text check (char_length(destination_label) <= 100),
  status trip_status not null default 'planned',
  start_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  member_limit int not null default 30 check (member_limit between 2 and 50),
  behind_threshold_m int not null default 2000 check (behind_threshold_m between 200 and 20000),
  behind_seconds int not null default 90 check (behind_seconds between 30 and 600),
  signal_lost_seconds int not null default 120 check (signal_lost_seconds between 60 and 900),
  purge_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.trips(owner_id);
create index on public.trips(status);

create table public.trip_members (
  trip_id uuid references public.trips(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role member_role not null default 'member',
  state member_state not null default 'active',
  quick_status text check (quick_status in ('ok','stopping','need_help','low_fuel')),
  sharing_paused boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on public.trip_members(user_id) where state = 'active';

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  code_hash bytea not null unique,         -- SHA-256 of 8-char code; raw code shown once
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null,
  max_uses int not null default 30 check (max_uses between 1 and 100),
  uses int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rally_points (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  kind text not null check (kind in ('fuel','food','meet','rest','hazard')),
  label text not null check (char_length(label) between 1 and 60),
  note text check (char_length(note) <= 200),
  location geography(Point,4326) not null,
  expires_at timestamptz not null default now() + interval '6 hours',
  created_at timestamptz not null default now()
);
create index on public.rally_points using gist(location);
create index on public.rally_points(trip_id);

create table public.rally_arrivals (
  rally_id uuid references public.rally_points(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  arrived_at timestamptz not null default now(),
  primary key (rally_id, user_id)
);
```

## 4. Location tables

```sql
create table public.location_latest (
  trip_id uuid references public.trips(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  seq bigint not null,
  location geography(Point,4326) not null,
  speed_mps real check (speed_mps between 0 and 120),
  heading real check (heading between 0 and 360),
  accuracy_m real,
  battery_pct smallint check (battery_pct between 0 and 100),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on public.location_latest using gist(location);

create table public.location_breadcrumbs (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seq bigint not null,
  location geography(Point,4326) not null,
  speed_mps real,
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (trip_id, user_id, seq)       -- idempotency
) partition by range (recorded_at);          -- monthly partitions via pg_cron job
create index on public.location_breadcrumbs (trip_id, user_id, recorded_at);

create table public.member_alert_state (
  trip_id uuid, user_id uuid,
  behind_since timestamptz,
  last_alert_at timestamptz,
  primary key (trip_id, user_id)
);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  subject_user uuid references public.profiles(id) on delete set null,
  kind alert_kind not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index on public.alerts(trip_id, created_at desc);

create table public.sos_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  location geography(Point,4326),
  battery_pct smallint,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  resolved_at timestamptz
);
create table public.sos_acks (
  sos_id uuid references public.sos_events(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  acked_at timestamptz not null default now(),
  primary key (sos_id, user_id)
);
```

## 5. Security and compliance tables

```sql
-- OTP challenges: only server (service role) touches this table. RLS enabled, NO policies => no client access.
create table public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  purpose text not null check (purpose in ('signup','login','reset','delete','email_change','export')),
  code_hash bytea not null,                      -- HMAC-SHA256(code, pepper || id)
  attempts smallint not null default 0,
  max_attempts smallint not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  locked_at timestamptz,
  ip inet,
  created_at timestamptz not null default now()
);
create index on public.otp_challenges(user_id, created_at desc);

create table public.session_2fa (
  session_id uuid primary key,                   -- auth.sessions.id (JWT session_id claim)
  user_id uuid not null,
  verified_at timestamptz not null default now(),
  method text not null default 'email_otp',
  revoked_at timestamptz
);

create table public.trusted_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash bytea not null unique,
  label text,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,                             -- e.g. 'otp_send:acct:<id>' or 'otp_send:ip:<hash>'
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table public.consents (
  user_id uuid references public.profiles(id) on delete cascade,
  doc text not null check (doc in ('privacy','terms','background_location')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, doc, version)
);

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_token text not null unique,
  platform text not null check (platform in ('android','ios')),
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,                          -- 'login_failed','otp_locked','role_change','sos_created',...
  target text,
  meta jsonb not null default '{}'              -- no coordinates, no raw emails
);

create table public.consent_records (  -- survives account deletion, no direct identifiers
  user_hash bytea not null, doc text not null, version text not null, accepted_at timestamptz not null
);

create table public.deletion_requests (
  user_id uuid primary key,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null default now() + interval '30 days',
  completed_at timestamptz
);

create table public.app_config (key text primary key, value jsonb not null); -- min_supported_version, maintenance flag
```

## 6. Helper functions
```sql
create or replace function public.is_2fa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt() ->> 'twofa')::boolean, false)
     and not exists (select 1 from public.session_2fa s
                     where s.session_id = (auth.jwt() ->> 'session_id')::uuid and s.revoked_at is not null);
$$;

create or replace function public.is_active_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = t and m.user_id = auth.uid() and m.state = 'active');
$$;

create or replace function public.is_leader(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = t and m.user_id = auth.uid()
                   and m.state = 'active' and m.role in ('owner','co_leader'));
$$;
```
Custom access token hook (adds claim):
```sql
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable as $$
declare claims jsonb := event->'claims'; ok boolean;
begin
  select exists (select 1 from public.session_2fa
                 where session_id = (claims->>'session_id')::uuid and revoked_at is null) into ok;
  claims := jsonb_set(claims, '{twofa}', to_jsonb(ok));
  return jsonb_set(event, '{claims}', claims);
end $$;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on public.session_2fa to supabase_auth_admin;  -- plus a policy for that role if RLS applies
```

## 7. RLS policies (pattern; apply to all tables)
```sql
alter table public.trips enable row level security;
alter table public.trips force row level security;

create policy trips_select on public.trips for select to authenticated
  using (public.is_2fa_ok() and public.is_active_member(id));
create policy trips_insert on public.trips for insert to authenticated
  with check (public.is_2fa_ok() and owner_id = auth.uid());
create policy trips_update on public.trips for update to authenticated
  using (public.is_2fa_ok() and public.is_leader(id))
  with check (public.is_2fa_ok() and public.is_leader(id));
-- no delete policy: deletion via RPC/job only

alter table public.profiles enable row level security;
create policy profiles_self on public.profiles for all to authenticated
  using (public.is_2fa_ok() and id = auth.uid()) with check (id = auth.uid());
create policy profiles_trip_peers_read on public.profiles for select to authenticated
  using (public.is_2fa_ok() and exists (
    select 1 from public.trip_members a join public.trip_members b using (trip_id)
    where a.user_id = auth.uid() and b.user_id = profiles.id and a.state='active' and b.state='active'));
-- NOTE: expose only safe columns to peers via a view (display_name, avatar_path, vehicle_label); never emergency contact.

alter table public.location_latest enable row level security;
create policy loc_latest_read on public.location_latest for select to authenticated
  using (public.is_2fa_ok() and public.is_active_member(trip_id)
         and not exists (select 1 from public.profiles p where p.id = user_id and p.ghost_mode)
         and not exists (select 1 from public.trip_members m where m.trip_id = location_latest.trip_id
                         and m.user_id = location_latest.user_id and m.sharing_paused));
create policy loc_latest_write on public.location_latest for insert to authenticated
  with check (public.is_2fa_ok() and user_id = auth.uid() and public.is_active_member(trip_id)
              and exists (select 1 from public.trips t where t.id = trip_id and t.status='active'));
create policy loc_latest_update on public.location_latest for update to authenticated
  using (public.is_2fa_ok() and user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.location_breadcrumbs enable row level security;
create policy crumbs_read_own_or_leader on public.location_breadcrumbs for select to authenticated
  using (public.is_2fa_ok() and (user_id = auth.uid() or public.is_leader(trip_id)));
create policy crumbs_insert_own on public.location_breadcrumbs for insert to authenticated
  with check (public.is_2fa_ok() and user_id = auth.uid() and public.is_active_member(trip_id));

-- Server-only tables: RLS on, zero policies
alter table public.otp_challenges enable row level security;
alter table public.session_2fa enable row level security;
alter table public.rate_limits enable row level security;
alter table public.trusted_devices enable row level security; -- manage via functions only
alter table public.audit_log enable row level security;       -- select for service role only
```
Realtime authorization (private channels):
```sql
create policy realtime_trip_channel_read on realtime.messages for select to authenticated
  using (public.is_2fa_ok() and exists (
    select 1 from public.trip_members m join public.trips t on t.id = m.trip_id
    where m.user_id = auth.uid() and m.state='active' and t.status='active'
      and realtime.topic() = 'trip:' || m.trip_id::text));
create policy realtime_trip_channel_write on realtime.messages for insert to authenticated
  with check (public.is_2fa_ok() and exists (
    select 1 from public.trip_members m join public.trips t on t.id = m.trip_id
    where m.user_id = auth.uid() and m.state='active' and t.status='active'
      and realtime.topic() = 'trip:' || m.trip_id::text));
```

## 8. Server-side functions and triggers
- `evaluate_falling_behind()` (trigger on `location_latest` insert/update): distance to leader via `ST_Distance(a.location, leader.location)`; update `member_alert_state`; insert `alerts` if sustained and cooldown elapsed.
- `flag_signal_lost()` (cron, every minute): for active trips, members with `received_at < now() - signal_lost_seconds` and no recent alert.
- `end_trip(trip_id)` (RPC, leader): set status=ended, `ended_at`, `purge_after = now() + retention`.
- `purge_expired()` (cron nightly): delete breadcrumbs/trips past `purge_after`, `otp_challenges` > 24 h, expired `rate_limits`, expired `trusted_devices`, expired rallies.
- `create_partitions()` (cron monthly): next 2 months of `location_breadcrumbs`.
- `process_deletions()` (cron hourly): erase users with `deletion_requests.purge_after <= now()` — cascades via FKs; anonymize audit rows (`actor` → null).
- Webhooks (`pg_net`/Database Webhooks) on `alerts` and `sos_events` inserts → `notify`.

## 9. Indexing and performance notes
GiST on geography columns; partial index for active members; partition pruning by `recorded_at`; `location_latest` is tiny (≤ members) and hot — keep rows narrow; run `EXPLAIN (ANALYZE)` on roster query and falling-behind trigger with 50 members; vacuum settings default but monitor bloat on `location_latest` (high update rate) — consider `fillfactor=70`.

## 10. Data retention and deletion matrix
| Data | Retention | Deleted on account deletion |
|---|---|---|
| Profile | account life | Yes |
| Trip membership | account life | Yes (trip persists if other members; owner transferred or trip purged) |
| Breadcrumbs | per user setting (0/7/30 d after trip end) | Yes |
| `location_latest` | until trip end + 24 h | Yes |
| SOS events | 1 year | Anonymized (user_id null) |
| OTP challenges | 24 h | Yes |
| Audit log | 1 year | Actor anonymized |
| Consents | rows deleted with account; a minimal record (hashed user id, doc, version, timestamp) kept 3 years in `consent_records` | Deleted / hashed record kept |

## 11. Migrations
Supabase CLI migrations in `supabase/migrations/NNN_name.sql`, forward-only, reviewed, applied via CI to staging then prod; every migration ships with pgTAP tests (07); rollbacks = new forward migration.
