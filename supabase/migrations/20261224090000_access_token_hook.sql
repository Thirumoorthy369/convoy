-- P1-04: Custom Access Token Hook (docs/06 §6, 09 §8.4). Adds twofa=true only when a live
-- session_2fa row exists for this user and session. Any doubt or error yields false (fail closed).
create function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_claims jsonb := event -> 'claims';
  v_ok boolean := false;
begin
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

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- The hook runs as supabase_auth_admin: read-only access to session_2fa, nothing else.
grant select on public.session_2fa to supabase_auth_admin;
create policy session_2fa_auth_admin_read on public.session_2fa
  for select to supabase_auth_admin using (true);
