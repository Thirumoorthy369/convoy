-- RLS-09: every SECURITY DEFINER function in public must pin its search_path.
begin;
select plan(2);

select is_empty(
  $$ select p.proname
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') $$,
  'every public SECURITY DEFINER function sets search_path'
);

create function public._definer_probe() returns int language sql security definer as $$ select 1 $$;
select isnt_empty(
  $$ select p.proname
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') $$,
  'guard query detects a definer function without search_path'
);

select * from finish();
rollback;
