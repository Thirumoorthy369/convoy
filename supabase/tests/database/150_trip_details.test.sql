-- P2-15, P2-18: what the settings and map screens read back (F-06, S17).
begin;
select plan(6);

insert into auth.users (id, aud, role, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000a001', 'authenticated', 'authenticated', 'd1@test.invalid', '{}');
insert into public.session_2fa (session_id, user_id)
values ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a001');
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000a001',
  'role', 'authenticated', 'twofa', true, 'session_id', '00000000-0000-0000-0000-00000000b001')::text, true);
set local role authenticated;

select lives_ok($$ select public.create_trip('Coast run', 'Pondicherry', 11.93, 79.83, now() + interval '1 day') $$, 'trip with pin and start time');
select is((select (round(destination_lat::numeric, 2), round(destination_lng::numeric, 2))::text from public.my_trips()),
          '(11.93,79.83)', 'the pin comes back as latitude and longitude');
select is((select (member_limit, behind_threshold_m, behind_seconds, signal_lost_seconds)::text from public.my_trips()),
          '(30,2000,90,120)', 'settings come back');
select lives_ok($$ update public.trips set destination = 'SRID=4326;POINT(77.59 12.97)', behind_threshold_m = 500 where name = 'Coast run' $$,
                'a leader can move the pin and change a threshold');
select is((select (round(destination_lat::numeric, 2), behind_threshold_m)::text from public.my_trips()), '(12.97,500)', 'change is read back');
select throws_ok($$ update public.trips set behind_threshold_m = 100 where name = 'Coast run' $$, '23514', null, 'threshold bounds enforced');

select * from finish();
rollback;
