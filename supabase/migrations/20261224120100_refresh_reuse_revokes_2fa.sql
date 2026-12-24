-- AUTH-15: on refresh-token reuse the auth server revokes the session's tokens but keeps the session
-- row, so its second factor stayed valid. Revoke it when a session is left with no usable token.
-- Deferred to commit: a normal rotation revokes the old token and issues the new one together.
create function public.revoke_2fa_on_token_family_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.refresh_tokens t where t.session_id = new.session_id and not t.revoked) then
    update public.session_2fa set revoked_at = clock_timestamp()
     where session_id = new.session_id and revoked_at is null;
  end if;
  return null;
end $$;
revoke execute on function public.revoke_2fa_on_token_family_revoked() from public, anon, authenticated;

create constraint trigger revoke_2fa_on_token_family_revoked
  after update on auth.refresh_tokens
  deferrable initially deferred
  for each row when (new.revoked)
  execute function public.revoke_2fa_on_token_family_revoked();
