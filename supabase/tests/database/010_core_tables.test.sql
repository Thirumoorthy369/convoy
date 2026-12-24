-- P1-01: profiles (+ auto-create trigger), app_config, consents, consent_records, audit_log
begin;
select plan(25);

select has_table('public', t, t || ' exists')
  from unnest(array['profiles', 'app_config', 'consents', 'consent_records', 'audit_log']) as t;

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('profiles', 'app_config', 'consents', 'consent_records', 'audit_log')
      and c.relrowsecurity and c.relforcerowsecurity),
  5, 'all five tables have RLS enabled and forced'
);

-- handle_new_user: every auth user gets a profile; names are normalised to the 2..40 char rule
insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'a@test.invalid', '{"display_name":"  Ravi  "}'),
  ('00000000-0000-0000-0000-0000000000a2', 'authenticated', 'authenticated', 'b@test.invalid', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'authenticated', 'authenticated', 'c@test.invalid', '{"display_name":"x"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'authenticated', 'authenticated', 'd@test.invalid',
     jsonb_build_object('display_name', repeat('z', 80)));

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'Ravi', 'name is trimmed');
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), 'Rider', 'missing name falls back to Rider');
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'Rider', 'too-short name falls back to Rider');
select is((select char_length(display_name) from public.profiles where id = '00000000-0000-0000-0000-0000000000a4'), 40, 'long name is cut to 40');

-- defaults (docs/06 §3)
select is((select ghost_mode from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), false, 'ghost_mode defaults to false');
select is((select precision_mode from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'exact', 'precision defaults to exact');
select is((select breadcrumb_retention_days from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 30, 'retention defaults to 30');
select is((select theme_pref from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'system', 'theme defaults to system');

-- constraints
select throws_ok($$ update public.profiles set display_name = 'x' where id = '00000000-0000-0000-0000-0000000000a1' $$, '23514', null, 'display_name < 2 chars rejected');
select throws_ok($$ update public.profiles set precision_mode = 'wild' where id = '00000000-0000-0000-0000-0000000000a1' $$, '23514', null, 'invalid precision rejected');
select throws_ok($$ update public.profiles set breadcrumb_retention_days = 5 where id = '00000000-0000-0000-0000-0000000000a1' $$, '23514', null, 'retention must be 0/7/30');
select throws_ok($$ update public.profiles set emergency_contact_phone = 'abc' where id = '00000000-0000-0000-0000-0000000000a1' $$, '23514', null, 'phone format enforced');

-- updated_at trigger
update public.profiles set created_at = now() - interval '1 day', updated_at = now() - interval '1 day'
 where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set vehicle_label = 'Bullet' where id = '00000000-0000-0000-0000-0000000000a1';
select cmp_ok((select updated_at from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), '>', now() - interval '1 minute', 'updated_at is bumped on update');

-- consents
select throws_ok($$ insert into public.consents (user_id, doc, version) values ('00000000-0000-0000-0000-0000000000a1', 'cookies', '1.0') $$, '23514', null, 'unknown consent doc rejected');
insert into public.consents (user_id, doc, version) values ('00000000-0000-0000-0000-0000000000a1', 'privacy', '1.0');
select throws_ok($$ insert into public.consents (user_id, doc, version) values ('00000000-0000-0000-0000-0000000000a1', 'privacy', '1.0') $$, '23505', null, 'same consent version cannot be recorded twice');

-- app_config seeded with the keys the app gates on
select is((select value ->> 'privacy' from public.app_config where key = 'legal_versions'), '1.0', 'legal_versions.privacy seeded');
select is((select value ->> 'terms' from public.app_config where key = 'legal_versions'), '1.0', 'legal_versions.terms seeded');
select ok((select value ->> 'enabled' = 'false' from public.app_config where key = 'maintenance'), 'maintenance seeded off');

-- handle_new_user is a trigger function only
select ok(not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'), 'authenticated cannot execute handle_new_user');

select * from finish();
rollback;
