-- F-006 (High): the password is the first factor. Supabase Auth also offers magic-link, emailed-code
-- and recovery sign-in, which need only the mailbox - the same mailbox our second factor goes to.
-- The token hook now issues tokens only for sessions that started with a password ("amr" claim).
create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_claims jsonb := event -> 'claims';
  v_ok boolean := false;
  v_password boolean := false;
begin
  begin
    -- amr entries are objects ({"method": "password", ...}) or plain strings, by server version
    select exists (
      select 1 from jsonb_array_elements(v_claims -> 'amr') m
       where coalesce(m ->> 'method', m #>> '{}') = 'password') into v_password;
  exception when others then
    v_password := false;
  end;

  if not v_password then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'Sign in with your email and password.'));
  end if;

  begin
    select exists (
      select 1 from public.session_2fa s
       where s.session_id = (v_claims ->> 'session_id')::uuid
         and s.user_id = (event ->> 'user_id')::uuid
         and s.revoked_at is null) into v_ok;
  exception when others then
    v_ok := false;
  end;
  return jsonb_set(event, '{claims}', jsonb_set(v_claims, '{twofa}', to_jsonb(coalesce(v_ok, false))));
end $$;
