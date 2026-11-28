-- Convites: update so nas colunas que o app renova (0014)
begin;
select plan(14);

insert into auth.users (id, email) values ('a0000000-0000-4000-a000-000000000001', 'dono@teste.test');
insert into public.workspaces (id, name, slug) values
  ('b0000000-0000-4000-a000-000000000001', 'A', 'a'),
  ('b0000000-0000-4000-a000-000000000002', 'B', 'b');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-4000-a000-000000000001', 'a0000000-0000-4000-a000-000000000001', 'owner'),
  ('b0000000-0000-4000-a000-000000000002', 'a0000000-0000-4000-a000-000000000001', 'owner');
insert into public.invitations (id, workspace_id, email, invited_by) values
  ('d0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'convidada@teste.test',
   'a0000000-0000-4000-a000-000000000001');

-- Privilegios por coluna
select ok(has_column_privilege('authenticated', 'public.invitations', 'role', 'update'), 'edita role');
select ok(has_column_privilege('authenticated', 'public.invitations', 'project_ids', 'update'), 'edita project_ids');
select ok(has_column_privilege('authenticated', 'public.invitations', 'invited_by', 'update'), 'edita invited_by');
select ok(has_column_privilege('authenticated', 'public.invitations', 'expires_at', 'update'), 'edita expires_at');
select ok(has_column_privilege('authenticated', 'public.invitations', 'accepted_at', 'update'), 'edita accepted_at (reconvite)');
select ok(not has_column_privilege('authenticated', 'public.invitations', 'workspace_id', 'update'), 'nao edita workspace_id');
select ok(not has_column_privilege('authenticated', 'public.invitations', 'email', 'update'), 'nao edita email');
select ok(not has_column_privilege('authenticated', 'public.invitations', 'id', 'update'), 'nao edita id');
select ok(not has_column_privilege('authenticated', 'public.invitations', 'created_at', 'update'), 'nao edita created_at');
select ok(not has_table_privilege('anon', 'public.invitations', 'update'), 'anon nao edita convites');

-- Na pratica, com o token do dono
select set_config('request.jwt.claims',
  json_build_object('sub', 'a0000000-0000-4000-a000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$ update public.invitations set email = 'outra@teste.test' $$, '42501', null, 'dono nao troca o e-mail do convite');
select throws_ok($$ update public.invitations set workspace_id = 'b0000000-0000-4000-a000-000000000002' $$, '42501', null,
  'dono nao move o convite para outro workspace');

-- O reconvite do app (saveInvitation) continua valendo
update public.invitations
   set role = 'admin', project_ids = '{}', invited_by = auth.uid(),
       expires_at = now() + interval '7 days', accepted_at = null
 where workspace_id = 'b0000000-0000-4000-a000-000000000001' and email = 'convidada@teste.test';
select is((select role::text from public.invitations where id = 'd0000000-0000-4000-a000-000000000001'), 'admin',
  'reconvite renova o convite');
select throws_ok($$ insert into public.invitations (workspace_id, email, invited_by)
  values ('b0000000-0000-4000-a000-000000000001', 'convidada@teste.test', auth.uid()) $$, '23505', null,
  'convite repetido da 23505, que o app trata como reconvite');

reset role;
select * from finish();
rollback;
