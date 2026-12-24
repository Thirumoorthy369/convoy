-- Baseline extensions (docs/06 §1). Installed outside `public` so their helper tables
-- (e.g. spatial_ref_sys) are not exposed through PostgREST without RLS.
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
