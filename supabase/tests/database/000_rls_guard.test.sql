-- Guard (RLS-12, docs/06 header): every table in `public` must have RLS enabled AND forced.
begin;
select plan(5);

select has_extension('extensions', 'postgis', 'postgis lives in the extensions schema');
select has_extension('extensions', 'pgcrypto', 'pgcrypto lives in the extensions schema');
select has_extension('pg_catalog', 'pg_cron', 'pg_cron is installed');

select is_empty(
  $$ select c.relname
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and not (c.relrowsecurity and c.relforcerowsecurity) $$,
  'every public table has RLS enabled and forced'
);

-- Negative control: the same query must catch a table that lacks RLS.
create table public._rls_probe (id int);
select isnt_empty(
  $$ select c.relname
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and not (c.relrowsecurity and c.relforcerowsecurity) $$,
  'guard query detects a public table without RLS'
);

select * from finish();
rollback;
