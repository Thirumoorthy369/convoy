-- P1-04: custom access token hook (docs/06 §6, 09 §8.4). twofa is true only for a live session_2fa
-- row of the same user and session; every other case, including errors, yields false (fail closed).
begin;
select plan(18);

insert into public.session_2fa (session_id, user_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1');
insert into public.session_2fa (session_id, user_id, revoked_at) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e1', now());

create function pg_temp.hook(uid text, sid text) returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object(
    'user_id', uid,
    'claims', jsonb_strip_nulls(jsonb_build_object('sub', uid, 'role', 'authenticated', 'session_id', sid,
      'amr', jsonb_build_array(jsonb_build_object('method', 'password'))))))
$$;

select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1') #> '{claims,twofa}',
  'true'::jsonb, 'verified session => twofa=true');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d9') #> '{claims,twofa}',
  'false'::jsonb, 'unverified session => twofa=false');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d2') #> '{claims,twofa}',
  'false'::jsonb, 'revoked session => twofa=false');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d1') #> '{claims,twofa}',
  'false'::jsonb, 'another user''s verified session => twofa=false');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', null) #> '{claims,twofa}',
  'false'::jsonb, 'missing session_id => twofa=false');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', 'not-a-uuid') #> '{claims,twofa}',
  'false'::jsonb, 'malformed session_id => twofa=false, no error');

-- an attacker-supplied twofa claim is overwritten
select is(public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000000e1","claims":{"twofa":true,"amr":["password"]}}') #> '{claims,twofa}',
  'false'::jsonb, 'incoming twofa=true is overwritten');
select is(pg_temp.hook('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1') #>> '{claims,role}',
  'authenticated', 'other claims are preserved');

-- only the auth server may call it
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'), 'auth admin can execute');
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'), 'authenticated cannot execute');
select ok(not has_function_privilege('anon', 'public.custom_access_token_hook(jsonb)', 'execute'), 'anon cannot execute');

-- access of the hook's caller: read-only on session_2fa, through a policy of its own. (The test role
-- cannot SET ROLE to supabase_auth_admin; __tests__/integration proves it through the real auth server.)
select ok(has_table_privilege('supabase_auth_admin', 'public.session_2fa', 'select'), 'auth admin can read session_2fa');
select ok(not has_table_privilege('supabase_auth_admin', 'public.session_2fa', 'insert, update, delete'), 'auth admin cannot write session_2fa');
select policies_are('public', 'session_2fa', array['session_2fa_auth_admin_read'], 'the only session_2fa policy is for the hook');

-- F-006: only sessions that started with a password get a token
select is(public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000000e1","claims":{"amr":[{"method":"magiclink"}]}}') #>> '{error,http_code}', '403', 'magic link refused');
select is(public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000000e1","claims":{"amr":[{"method":"otp"},{"method":"recovery"}]}}') #>> '{error,http_code}', '403', 'emailed code and recovery refused');
select is(public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000000e1","claims":{}}') #>> '{error,http_code}', '403', 'missing amr refused');
select is(public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000000e1","claims":{"amr":"password"}}') #>> '{error,http_code}', '403', 'malformed amr refused');

select * from finish();
rollback;
