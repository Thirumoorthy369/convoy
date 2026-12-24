-- P1-01: core tables (docs/06 §3, §5). Every table: RLS enabled AND forced; client privileges are
-- revoked first and re-granted narrowly together with the policies in a later migration.

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- profiles --------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  avatar_path text,
  vehicle_label text check (char_length(vehicle_label) <= 40),
  emergency_contact_name text check (char_length(emergency_contact_name) <= 60),
  emergency_contact_phone text check (emergency_contact_phone ~ '^\+?[0-9 ]{7,15}$'),
  theme_pref text default 'system' check (theme_pref in ('light', 'dark', 'system')),
  ghost_mode boolean not null default false,
  precision_mode text not null default 'exact' check (precision_mode in ('exact', 'approx')),
  breadcrumb_retention_days int not null default 30 check (breadcrumb_retention_days in (0, 7, 30)),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Every auth user gets a profile. Name comes from signup metadata, normalised to the 2..40 rule.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
begin
  if char_length(v_name) < 2 then
    v_name := 'Rider';
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- app_config: non-secret runtime config (min_supported_version, maintenance flag, legal versions) ---
create table public.app_config (
  key text primary key,
  value jsonb not null
);
insert into public.app_config (key, value) values
  ('legal_versions', '{"privacy": "1.0", "terms": "1.0"}'),
  ('min_supported_version', '"1.0.0"'),
  ('maintenance', '{"enabled": false, "message": ""}')
on conflict (key) do nothing;

-- consents (versioned acceptance) and the pseudonymous record that survives deletion --------------
create table public.consents (
  user_id uuid not null references public.profiles (id) on delete cascade,
  doc text not null check (doc in ('privacy', 'terms', 'background_location')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, doc, version)
);

create table public.consent_records (
  user_hash bytea not null,
  doc text not null,
  version text not null,
  accepted_at timestamptz not null
);

-- audit_log: append-only, service side only; no coordinates, no raw emails in meta ------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target text,
  meta jsonb not null default '{}'
);
create index audit_log_at_idx on public.audit_log (at desc);

-- RLS everywhere, privileges revoked until a policy + grant exists -----------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'app_config', 'consents', 'consent_records', 'audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;
