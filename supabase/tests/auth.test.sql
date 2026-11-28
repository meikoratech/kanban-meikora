-- handle_new_user, convites e sincronizacao de e-mail
begin;
select plan(19);

insert into auth.users (id, email) values ('a0000000-0000-4000-a000-000000000001', 'dono@teste.test');
insert into public.workspaces (id, name, slug) values
  ('b0000000-0000-4000-a000-000000000001', 'A', 'a'),
  ('b0000000-0000-4000-a000-000000000002', 'B', 'b');
insert into public.workspace_members (workspace_id, user_id, role)
values ('b0000000-0000-4000-a000-000000000001', 'a0000000-0000-4000-a000-000000000001', 'owner');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'Site', 'WEB'),
  ('c0000000-0000-4000-a000-000000000002', 'b0000000-0000-4000-a000-000000000002', 'Outro', 'OUT');

-- Convite comum, com um projeto de outro workspace infiltrado
insert into public.invitations (workspace_id, email, role, project_ids)
values ('b0000000-0000-4000-a000-000000000001', 'nova@teste.test', 'admin',
        array['c0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000002']::uuid[]);
insert into auth.users (id, email, raw_user_meta_data)
values ('a0000000-0000-4000-a000-000000000002', 'nova@teste.test', '{"full_name":"Nova"}');

select is((select full_name from public.profiles where id = 'a0000000-0000-4000-a000-000000000002'), 'Nova', 'cria o perfil com o nome');
select is((select email from public.profiles where id = 'a0000000-0000-4000-a000-000000000002'), 'nova@teste.test', 'cria o perfil com o e-mail');
select ok((select email_assigned from public.notification_preferences where user_id = 'a0000000-0000-4000-a000-000000000002'), 'cria as preferencias');
select is((select role::text from public.workspace_members where user_id = 'a0000000-0000-4000-a000-000000000002'), 'admin', 'entra no workspace com o papel do convite');
select is((select count(*) from public.project_members where user_id = 'a0000000-0000-4000-a000-000000000002' and project_id = 'c0000000-0000-4000-a000-000000000001'), 1::bigint, 'entra no projeto do convite');
select is((select count(*) from public.project_members where user_id = 'a0000000-0000-4000-a000-000000000002' and project_id = 'c0000000-0000-4000-a000-000000000002'), 0::bigint, 'nao entra em projeto de outro workspace');
select isnt((select accepted_at from public.invitations where email = 'nova@teste.test'), null, 'marca o convite como consumido');

-- Sem convite
insert into auth.users (id, email) values ('a0000000-0000-4000-a000-000000000003', 'sem@teste.test');
select is((select count(*) from public.workspace_members where user_id = 'a0000000-0000-4000-a000-000000000003'), 0::bigint, 'sem convite nao entra em workspace');

-- Convite expirado
insert into public.invitations (workspace_id, email, expires_at)
values ('b0000000-0000-4000-a000-000000000001', 'velha@teste.test', now() - interval '1 day');
insert into auth.users (id, email) values ('a0000000-0000-4000-a000-000000000004', 'velha@teste.test');
select is((select count(*) from public.workspace_members where user_id = 'a0000000-0000-4000-a000-000000000004'), 0::bigint, 'convite expirado nao vale');
select is((select accepted_at from public.invitations where email = 'velha@teste.test'), null, 'convite expirado segue sem consumo');

-- E-mail em maiusculas nao passa pela tabela
select throws_ok($$ insert into public.invitations (workspace_id, email) values ('b0000000-0000-4000-a000-000000000001', 'A@teste.test') $$, '23514', null, 'convite guarda e-mail em minusculas');

-- Convite para quem ja tem conta
insert into public.invitations (workspace_id, email, role, project_ids)
values ('b0000000-0000-4000-a000-000000000001', 'sem@teste.test', 'member', array['c0000000-0000-4000-a000-000000000001']::uuid[]);
select is((select role::text from public.workspace_members where user_id = 'a0000000-0000-4000-a000-000000000003'), 'member', 'convite para conta existente entra na hora');
select is((select count(*) from public.project_members where user_id = 'a0000000-0000-4000-a000-000000000003'), 1::bigint, 'e ja coloca no projeto');

-- Reconvite nao muda papel de quem ja esta
insert into public.invitations (workspace_id, email, role)
values ('b0000000-0000-4000-a000-000000000001', 'dono@teste.test', 'member');
select is((select role::text from public.workspace_members where user_id = 'a0000000-0000-4000-a000-000000000001'), 'owner', 'convite nao rebaixa quem ja e membro');

-- O convite so vale para o proprio workspace
select is((select count(*) from public.workspace_members where workspace_id = 'b0000000-0000-4000-a000-000000000002'), 0::bigint, 'nada vaza para outro workspace');

-- Troca de e-mail no Auth
update auth.users set email = 'novo-email@teste.test' where id = 'a0000000-0000-4000-a000-000000000003';
select is((select email from public.profiles where id = 'a0000000-0000-4000-a000-000000000003'), 'novo-email@teste.test', 'perfil acompanha o e-mail do Auth');

-- Funcoes fora da API
select ok(not has_function_privilege('authenticated', 'app_private.consume_invitations(uuid, text)', 'execute'), 'authenticated nao chama consume_invitations');
select ok(not has_function_privilege('anon', 'app_private.is_workspace_admin(uuid)', 'execute'), 'anon nao chama as funcoes de acesso');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'), 'schema public nao tem funcoes expostas');

select * from finish();
rollback;
