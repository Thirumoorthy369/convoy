-- P1-26: the only client write path for consents. Caller must have passed the second factor and may
-- only record the versions that are current in app_config.
create function public.record_consents(p_terms text, p_privacy text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_current jsonb;
begin
  if not public.is_2fa_ok() then
    raise insufficient_privilege using message = 'second factor required';
  end if;
  select c.value into v_current from public.app_config c where c.key = 'legal_versions';
  if p_terms is distinct from v_current ->> 'terms' or p_privacy is distinct from v_current ->> 'privacy' then
    raise invalid_parameter_value using message = 'not the current version';
  end if;
  insert into public.consents (user_id, doc, version)
  values (auth.uid(), 'terms', p_terms), (auth.uid(), 'privacy', p_privacy)
  on conflict do nothing;
end $$;
revoke execute on function public.record_consents(text, text) from public, anon;
grant execute on function public.record_consents(text, text) to authenticated;
