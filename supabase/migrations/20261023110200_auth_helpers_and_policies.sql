-- P1-03 / P1-05: is_2fa_ok() and the first policies. Every policy on user data requires is_2fa_ok().
-- (is_active_member / is_leader arrive with trip_members in P2-01.)

-- True only when the JWT carries twofa=true AND a live (non-revoked) session_2fa row exists for this
-- user and session. Stricter than docs/06 §6, which only checks "not revoked": a forged-but-signed
-- or stale claim without a server-side row is rejected (fail closed, DECISIONS D-020).
create function public.is_2fa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'twofa') = 'true', false)
     and exists (
       select 1 from public.session_2fa s
        where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
          and s.user_id = auth.uid()
          and s.revoked_at is null)
$$;
revoke execute on function public.is_2fa_ok() from public, anon;
grant execute on function public.is_2fa_ok() to authenticated;

-- profiles: a user reads/updates only their own row; trip peers get a safe view in P2.
-- Column-level UPDATE grant keeps id, disabled_at and timestamps out of client hands.
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path, vehicle_label, emergency_contact_name, emergency_contact_phone,
              theme_pref, ghost_mode, precision_mode, breadcrumb_retention_days)
  on public.profiles to authenticated;
create policy profiles_select_self on public.profiles for select to authenticated
  using ((select public.is_2fa_ok()) and id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
  using ((select public.is_2fa_ok()) and id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- consents: read own; writes only through the record_consents RPC (P1-26).
grant select on public.consents to authenticated;
create policy consents_select_self on public.consents for select to authenticated
  using ((select public.is_2fa_ok()) and user_id = (select auth.uid()));

-- app_config: non-secret, readable before login (maintenance / update-required screen S27).
grant select on public.app_config to anon, authenticated;
create policy app_config_read on public.app_config for select to anon, authenticated using (true);
