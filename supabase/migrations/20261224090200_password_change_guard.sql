-- F-004 (High): Supabase Auth lets any signed-in session change its own password, including one that
-- has not passed the second factor. A password change on a confirmed account now needs a single-use,
-- short-lived grant that only server code (after an emailed code) can create. Without it the old
-- password is silently kept - silent, so that an internal re-hash at sign-in can never break login.
-- Administrative password changes must insert a grant first.

create table public.password_change_grants (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.password_change_grants enable row level security;
alter table public.password_change_grants force row level security;
revoke all on table public.password_change_grants from anon, authenticated;

create function public.guard_password_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_expires timestamptz;
begin
  -- Unconfirmed accounts are not owned yet (sign-up retry); nothing to protect.
  if new.encrypted_password is distinct from old.encrypted_password and old.email_confirmed_at is not null then
    delete from public.password_change_grants g where g.user_id = old.id returning g.expires_at into v_expires;
    if v_expires is null or v_expires <= clock_timestamp() then
      new.encrypted_password := old.encrypted_password;
      insert into public.audit_log (actor, action) values (old.id, 'password_change_blocked');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_password_change() from public, anon, authenticated;

create trigger guard_password_change before update on auth.users
  for each row execute function public.guard_password_change();
