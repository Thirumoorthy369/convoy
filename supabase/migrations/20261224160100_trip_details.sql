-- P2-15, P2-18 (F-06, S17): the trip list also carries the destination pin and the trip settings.
drop function public.my_trips();
create function public.my_trips()
returns table (id uuid, name text, status public.trip_status, role public.member_role,
               member_count int, destination_label text, start_at timestamptz,
               destination_lat double precision, destination_lng double precision,
               member_limit int, behind_threshold_m int, behind_seconds int,
               signal_lost_seconds int)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.status, m.role,
         (select count(*)::int from public.trip_members c where c.trip_id = t.id and c.state = 'active'),
         t.destination_label, t.start_at,
         extensions.st_y(t.destination::extensions.geometry),
         extensions.st_x(t.destination::extensions.geometry),
         t.member_limit, t.behind_threshold_m, t.behind_seconds, t.signal_lost_seconds
    from public.trip_members m
    join public.trips t on t.id = m.trip_id
   where public.is_2fa_ok() and m.user_id = auth.uid() and m.state = 'active'
   order by (t.status = 'active') desc, (t.status = 'planned') desc, t.created_at desc
   limit 100
$$;
revoke execute on function public.my_trips() from public, anon;
grant execute on function public.my_trips() to authenticated;
