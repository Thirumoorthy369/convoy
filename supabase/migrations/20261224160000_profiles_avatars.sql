-- P2-19 (F-05, S20): profile picture in a private bucket, and what riders of one trip may see of each
-- other: name, vehicle and picture. Emergency contacts stay in the owner's own row (docs/06 §7).

-- One picture per rider at a fixed name, so nobody can fill the storage with files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/jpeg']);

alter table public.profiles
  add constraint profiles_avatar_path_own
  check (avatar_path is null or avatar_path = id::text || '/avatar.jpg');
alter table public.profiles
  add constraint profiles_emergency_name_clean
  check (emergency_contact_name is null or public.is_clean_text(emergency_contact_name));

-- Takes text because it is fed a folder name from a storage path.
create function public.shares_trip_with(p_user text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1
                   from public.trip_members mine
                   join public.trip_members theirs on theirs.trip_id = mine.trip_id
                  where mine.user_id = auth.uid() and mine.state = 'active'
                    and theirs.state = 'active' and theirs.user_id::text = p_user)
$$;
revoke execute on function public.shares_trip_with(text) from public, anon;
grant execute on function public.shares_trip_with(text) to authenticated;

create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select public.is_2fa_ok())
         and (name = (select auth.uid())::text || '/avatar.jpg'
              or (split_part(name, '/', 2) = 'avatar.jpg'
                  and public.shares_trip_with(split_part(name, '/', 1)))));
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (select public.is_2fa_ok())
              and name = (select auth.uid())::text || '/avatar.jpg');
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (select public.is_2fa_ok())
         and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (select public.is_2fa_ok())
         and name = (select auth.uid())::text || '/avatar.jpg');

-- The roster also carries the picture path. A changed return type needs the function re-created.
drop function public.trip_roster(uuid);
create function public.trip_roster(p_trip uuid)
returns table (user_id uuid, display_name text, vehicle_label text, role public.member_role,
               joined_at timestamptz, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.vehicle_label, m.role, m.joined_at, p.avatar_path
    from public.trip_members m
    join public.profiles p on p.id = m.user_id
   where public.is_2fa_ok() and public.is_active_member(p_trip)
     and m.trip_id = p_trip and m.state = 'active'
   order by m.role, m.joined_at
$$;
revoke execute on function public.trip_roster(uuid) from public, anon;
grant execute on function public.trip_roster(uuid) to authenticated;
