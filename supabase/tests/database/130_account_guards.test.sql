-- F-010: a confirmed account's email changes only with a grant the server wrote.
begin;
select plan(5);

insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000f01', 'guard@test.invalid', now());

select throws_ok(
  $$ update auth.users set email = 'thief@test.invalid' where id = '00000000-0000-0000-0000-000000000f01' $$,
  'EMAIL_CHANGE_NOT_ALLOWED', 'an ungranted change is refused');

select public.allow_email_change('00000000-0000-0000-0000-000000000f01', 'next@test.invalid');
select throws_ok(
  $$ update auth.users set email = 'thief@test.invalid' where id = '00000000-0000-0000-0000-000000000f01' $$,
  'EMAIL_CHANGE_NOT_ALLOWED', 'a grant covers only the address it names');
select lives_ok(
  $$ update auth.users set email = 'next@test.invalid' where id = '00000000-0000-0000-0000-000000000f01' $$,
  'the granted address is accepted');

select ok(not has_function_privilege('authenticated', 'public.allow_email_change(uuid,text)', 'execute')
          and not has_function_privilege('anon', 'public.allow_email_change(uuid,text)', 'execute'),
  'clients cannot grant themselves a change');
select ok(not has_table_privilege('authenticated', 'public.email_change_grants', 'select,insert,update,delete'),
  'clients cannot touch the grants');

select * from finish();
rollback;
