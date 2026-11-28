-- RLS de todas as tabelas. Pessoas:
--   dono    owner do workspace (nao esta em project_members)
--   membro  member do projeto WEB
--   leitor  viewer do projeto WEB
--   fora    no workspace, mas fora do projeto
--   externo em outro workspace
begin;
select plan(139);

create schema t;
grant usage on schema t to authenticated;

create function t.login(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function t.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

create function t.linhas(tabela text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I', tabela) into n;
  return n;
end $$;
grant execute on all functions in schema t to authenticated;

create function t.uid(nome text) returns uuid immutable language sql as $$
  select case nome
    when 'dono'    then 'a0000000-0000-4000-a000-000000000001'::uuid
    when 'membro'  then 'a0000000-0000-4000-a000-000000000002'::uuid
    when 'leitor'  then 'a0000000-0000-4000-a000-000000000003'::uuid
    when 'fora'    then 'a0000000-0000-4000-a000-000000000004'::uuid
    when 'externo' then 'a0000000-0000-4000-a000-000000000005'::uuid
    when 'admin'   then 'a0000000-0000-4000-a000-000000000006'::uuid
  end $$;
grant execute on function t.uid(text) to authenticated;

insert into auth.users (id, email)
select t.uid(n), n || '@teste.test' from unnest(array['dono','membro','leitor','fora','externo','admin']) n;

insert into public.workspaces (id, name, slug) values
  ('b0000000-0000-4000-a000-000000000001', 'A', 'a'),
  ('b0000000-0000-4000-a000-000000000002', 'B', 'b');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('admin'), 'admin'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('fora'), 'member'),
  ('b0000000-0000-4000-a000-000000000002', t.uid('externo'), 'owner');

insert into public.projects (id, workspace_id, name, identifier) values
  ('c0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'Site', 'WEB'),
  ('c0000000-0000-4000-a000-000000000002', 'b0000000-0000-4000-a000-000000000002', 'Outro', 'OUT');
insert into public.project_members (project_id, user_id, role) values
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');

insert into public.labels (id, project_id, name) values
  ('d0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', 'bug'),
  ('d0000000-0000-4000-a000-000000000002', 'c0000000-0000-4000-a000-000000000002', 'outro');

insert into public.tasks (id, project_id, title, state_id, created_by)
select 'e0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', 'Task',
       s.id, t.uid('dono')
  from public.states s
 where s.project_id = 'c0000000-0000-4000-a000-000000000001' and s.is_default;

insert into public.task_assignees (task_id, user_id) values ('e0000000-0000-4000-a000-000000000001', t.uid('membro'));
insert into public.task_labels (task_id, label_id) values ('e0000000-0000-4000-a000-000000000001', 'd0000000-0000-4000-a000-000000000001');
insert into public.task_comments (id, task_id, author_id, body_md) values
  ('f0000000-0000-4000-a000-000000000001', 'e0000000-0000-4000-a000-000000000001', t.uid('membro'), 'Do membro'),
  ('f0000000-0000-4000-a000-000000000002', 'e0000000-0000-4000-a000-000000000001', t.uid('dono'), 'Do dono');
insert into public.task_activity (task_id, actor_id, verb) values ('e0000000-0000-4000-a000-000000000001', t.uid('dono'), 'created');
insert into storage.objects (bucket_id, name) values ('attachments', 'e0000000-0000-4000-a000-000000000001/a');
insert into public.task_attachments (task_id, storage_path, file_name) values ('e0000000-0000-4000-a000-000000000001', 'e0000000-0000-4000-a000-000000000001/a', 'a.txt');
insert into public.pages (id, project_id, title) values ('10000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', 'Doc');
insert into public.page_versions (page_id, version, title, content_md) values ('10000000-0000-4000-a000-000000000001', 1, 'Doc', '');
insert into public.saved_views (project_id, owner_id, name, is_shared) values
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'Compartilhada', true),
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'Privada', false);
insert into public.notifications (user_id, task_id, type) values (t.uid('membro'), 'e0000000-0000-4000-a000-000000000001', 'assigned');
insert into public.invitations (workspace_id, email, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'novo@teste.test', t.uid('dono'));
insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key) values (t.uid('membro'), 'a@teste.test', 'task_assigned', '{}', 'rls:membro');

-- ---------------------------------------------------------------------------
-- Estrutura: nenhuma tabela escapa
-- ---------------------------------------------------------------------------
select is((select count(*)::int from pg_tables where schemaname = 'public'), 23, 'as 23 tabelas previstas existem');
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0, 'RLS ligada em todas as tabelas');
select is(
  (select count(*)::int from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'),
  0, 'anon nao tem privilegio em nenhuma tabela');
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'email_outbox' and grantee = 'authenticated'
      and privilege_type <> 'SELECT'),
  0, 'authenticated so le a fila de e-mail (o log da fase 6)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private' and p.prosecdef
      and not coalesce('search_path=""' = any (p.proconfig), false)),
  0, 'toda funcao security definer tem search_path vazio');

-- ---------------------------------------------------------------------------
-- Leitura: quem esta fora do projeto ve zero linhas
-- ---------------------------------------------------------------------------
select t.login(t.uid('fora'));
select is(t.linhas('projects'), 0::bigint, 'fora: projects');
select is(t.linhas('project_members'), 0::bigint, 'fora: project_members');
select is(t.linhas('states'), 0::bigint, 'fora: states');
select is(t.linhas('labels'), 0::bigint, 'fora: labels');
select is(t.linhas('tasks'), 0::bigint, 'fora: tasks');
select is(t.linhas('task_assignees'), 0::bigint, 'fora: task_assignees');
select is(t.linhas('task_labels'), 0::bigint, 'fora: task_labels');
select is(t.linhas('task_comments'), 0::bigint, 'fora: task_comments');
select is(t.linhas('task_activity'), 0::bigint, 'fora: task_activity');
select is(t.linhas('task_attachments'), 0::bigint, 'fora: task_attachments');
select is(t.linhas('pages'), 0::bigint, 'fora: pages');
select is(t.linhas('page_versions'), 0::bigint, 'fora: page_versions');
select is(t.linhas('saved_views'), 0::bigint, 'fora: saved_views');
select is(t.linhas('notifications'), 0::bigint, 'fora: notifications');
select is(t.linhas('invitations'), 0::bigint, 'fora: invitations (so admin)');
select is(t.linhas('workspaces'), 1::bigint, 'fora: ve o proprio workspace');
select is(t.linhas('workspace_members'), 5::bigint, 'fora: ve os colegas do workspace');
select is(t.linhas('profiles'), 5::bigint, 'fora: ve os perfis de quem compartilha o workspace');
select is(t.linhas('notification_preferences'), 1::bigint, 'fora: so a propria preferencia');
select is((select count(*) from public.email_outbox), 0::bigint, 'fora: nao ve o e-mail de outra pessoa');

select t.logout();
select t.login(t.uid('externo'));
select is(t.linhas('workspaces'), 1::bigint, 'externo: so o proprio workspace');
select is(t.linhas('workspace_members'), 1::bigint, 'externo: so a propria linha');
select is(t.linhas('profiles'), 1::bigint, 'externo: so o proprio perfil');
select is(t.linhas('invitations'), 0::bigint, 'externo: invitations');
select is(t.linhas('notification_preferences'), 1::bigint, 'externo: so a propria preferencia');
select is(t.linhas('projects'), 1::bigint, 'externo: so o projeto do proprio workspace');
select is((select count(*) from public.projects where identifier = 'WEB'), 0::bigint, 'externo: nao ve o projeto WEB');
select is((select count(*) from public.states where project_id = 'c0000000-0000-4000-a000-000000000001'), 0::bigint, 'externo: states do WEB');
select is((select count(*) from public.labels where project_id = 'c0000000-0000-4000-a000-000000000001'), 0::bigint, 'externo: labels do WEB');
select is(t.linhas('tasks'), 0::bigint, 'externo: tasks');
select is(t.linhas('task_comments'), 0::bigint, 'externo: task_comments');
select is((select count(*) from public.pages where project_id = 'c0000000-0000-4000-a000-000000000001'), 0::bigint, 'externo: pages do WEB');

-- Usuario sem workspace ve zero em tudo, menos em si
select t.logout();
insert into auth.users (id, email) values ('a0000000-0000-4000-a000-000000000009', 'sozinho@teste.test');
select t.login('a0000000-0000-4000-a000-000000000009');
select is(
  (select sum(t.linhas(tablename)) from pg_tables
    where schemaname = 'public' and tablename not in ('mcp_calls', 'profiles', 'notification_preferences')),
  0::numeric, 'sem workspace: zero linhas em todas as tabelas');
select is(t.linhas('profiles'), 1::bigint, 'sem workspace: so o proprio perfil');

-- Membro e leitor enxergam o projeto
select t.logout();
select t.login(t.uid('membro'));
select is(t.linhas('projects'), 1::bigint, 'membro: projects');
select is(t.linhas('project_members'), 2::bigint, 'membro: project_members');
select is(t.linhas('states'), 7::bigint, 'membro: states');
select is((select count(*) from public.labels), 1::bigint, 'membro: labels so do projeto');
select is(t.linhas('tasks'), 1::bigint, 'membro: tasks');
select is(t.linhas('task_assignees'), 1::bigint, 'membro: task_assignees');
select is(t.linhas('task_labels'), 1::bigint, 'membro: task_labels');
select is(t.linhas('task_comments'), 2::bigint, 'membro: task_comments');
-- A linha do teste e as duas dos triggers (criacao da task e responsavel).
-- 3 da fase 4 (criar, atribuir e a linha manual), mais label e anexo da fase 5.
select is(t.linhas('task_activity'), 5::bigint, 'membro: task_activity');
select is(t.linhas('task_attachments'), 1::bigint, 'membro: task_attachments');
select is(t.linhas('pages'), 2::bigint, 'membro: pages (Doc e a Visao geral criada com o projeto)');
select is(t.linhas('page_versions'), 1::bigint, 'membro: page_versions');
select is(t.linhas('saved_views'), 2::bigint, 'membro: as proprias views');
-- A manual, mais as da fase 5: atribuicao e o comentario do dono na task dele.
select is(t.linhas('notifications'), 3::bigint, 'membro: a propria notificacao');
select is(t.linhas('invitations'), 0::bigint, 'membro: invitations (so admin)');

select t.logout();
select t.login(t.uid('leitor'));
select is(t.linhas('tasks'), 1::bigint, 'leitor: le tasks');
select is(t.linhas('saved_views'), 1::bigint, 'leitor: so a view compartilhada');
select is(t.linhas('notifications'), 0::bigint, 'leitor: notificacao alheia nao');

-- Dono enxerga sem estar em project_members
select t.logout();
select t.login(t.uid('dono'));
select is(t.linhas('projects'), 1::bigint, 'dono: projects do workspace');
select is(t.linhas('tasks'), 1::bigint, 'dono: tasks');
select is(t.linhas('invitations'), 1::bigint, 'dono: invitations');
select is(t.linhas('notifications'), 0::bigint, 'dono: notificacao alheia nao');

-- ---------------------------------------------------------------------------
-- Escrita: fora do projeto e leitor nao gravam nada
-- ---------------------------------------------------------------------------
select t.logout();
select t.login(t.uid('fora'));
select throws_ok(format($$ insert into public.tasks (project_id, title, state_id, created_by)
  select 'c0000000-0000-4000-a000-000000000001', 'x', 'c0000000-0000-4000-a000-000000000001', %L $$, t.uid('fora')),
  null, null, 'fora: nao cria task');
select is_empty($$ update public.tasks set title = 'x' returning id $$, 'fora: nao edita task');
select is_empty($$ delete from public.tasks returning id $$, 'fora: nao apaga task');
select is_empty($$ update public.projects set name = 'x' returning id $$, 'fora: nao edita projeto');
select throws_ok($$ insert into public.labels (project_id, name) values ('c0000000-0000-4000-a000-000000000001', 'x') $$, '42501', null, 'fora: nao cria label');
select throws_ok(format($$ insert into public.project_members (project_id, user_id) values ('c0000000-0000-4000-a000-000000000001', %L) $$, t.uid('fora')), '42501', null, 'fora: nao entra no projeto sozinho');
select throws_ok(format($$ insert into public.task_comments (task_id, author_id, body_md) values ('e0000000-0000-4000-a000-000000000001', %L, 'x') $$, t.uid('fora')), '42501', null, 'fora: nao comenta');
select throws_ok(format($$ insert into public.pages (project_id, title, created_by) values ('c0000000-0000-4000-a000-000000000001', 'x', %L) $$, t.uid('fora')), '42501', null, 'fora: nao cria pagina');
select throws_ok(format($$ insert into public.saved_views (project_id, owner_id, name) values ('c0000000-0000-4000-a000-000000000001', %L, 'x') $$, t.uid('fora')), '42501', null, 'fora: nao cria view em projeto alheio');
select throws_ok($$ insert into public.invitations (workspace_id, email, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'x@teste.test', auth.uid()) $$, '42501', null, 'fora: nao convida');
select throws_ok($$ insert into public.projects (workspace_id, name, identifier, created_by) values ('b0000000-0000-4000-a000-000000000001', 'x', 'XX', auth.uid()) $$, '42501', null, 'membro comum do workspace nao cria projeto');

select t.logout();
select t.login(t.uid('leitor'));
select throws_ok($$ insert into public.tasks (project_id, title, state_id, created_by)
  select project_id, 'x', id, auth.uid() from public.states where is_default $$, '42501', null, 'leitor: nao cria task');
select is_empty($$ update public.tasks set title = 'x' returning id $$, 'leitor: nao edita task');
select throws_ok($$ insert into public.task_comments (task_id, author_id, body_md) values ('e0000000-0000-4000-a000-000000000001', auth.uid(), 'x') $$, '42501', null, 'leitor: nao comenta');
select is_empty($$ update public.pages set title = 'x' returning id $$, 'leitor: nao edita pagina');

-- ---------------------------------------------------------------------------
-- Escrita: membro
-- ---------------------------------------------------------------------------
select t.logout();
select t.login(t.uid('membro'));
select lives_ok($$ insert into public.tasks (project_id, title, state_id, created_by)
  select project_id, 'Nova', id, auth.uid() from public.states where is_default $$, 'membro: cria task');
select is((select max(sequence_id) from public.tasks), 2, 'numeracao segue o contador do projeto');
select throws_ok(format($$ insert into public.tasks (project_id, title, state_id, created_by)
  select project_id, 'x', id, %L from public.states where is_default $$, t.uid('dono')), '42501', null, 'membro: nao cria task em nome de outro');
select isnt_empty($$ update public.tasks set title = 'Editada' where sequence_id = 1 returning id $$, 'membro: edita task');
select is_empty($$ delete from public.tasks returning id $$, 'membro: nao apaga task (so admin do projeto)');
select throws_ok($$ update public.tasks set project_id = 'c0000000-0000-4000-a000-000000000002' $$, '42501', null, 'membro: nao move task de projeto');
select throws_ok($$ update public.tasks set sequence_id = 99 $$, '42501', null, 'membro: nao altera a numeracao');
select throws_ok($$ update public.projects set task_counter = 0 $$, '42501', null, 'membro: nao altera o contador');
select is_empty($$ update public.projects set name = 'x' returning id $$, 'membro: nao edita projeto');
select throws_ok($$ insert into public.labels (project_id, name) values ('c0000000-0000-4000-a000-000000000001', 'x') $$, '42501', null, 'membro: nao cria label');
select is_empty($$ update public.states set name = 'x' returning id $$, 'membro: nao edita estado');
select is_empty($$ update public.project_members set role = 'admin' where user_id = auth.uid() returning user_id $$, 'membro: nao se promove no projeto');
select is_empty($$ update public.workspace_members set role = 'owner' where user_id = auth.uid() returning user_id $$, 'membro: nao se promove no workspace');
select lives_ok($$ insert into public.task_comments (task_id, author_id, body_md) values ('e0000000-0000-4000-a000-000000000001', auth.uid(), 'Oi') $$, 'membro: comenta');
select throws_ok(format($$ insert into public.task_comments (task_id, author_id, body_md) values ('e0000000-0000-4000-a000-000000000001', %L, 'x') $$, t.uid('dono')), '42501', null, 'membro: nao comenta em nome de outro');
select isnt_empty($$ update public.task_comments set body_md = 'x' where id = 'f0000000-0000-4000-a000-000000000001' returning id $$, 'membro: edita o proprio comentario');
select is_empty($$ update public.task_comments set body_md = 'x' where id = 'f0000000-0000-4000-a000-000000000002' returning id $$, 'membro: nao edita comentario alheio');
select is_empty($$ delete from public.task_comments where id = 'f0000000-0000-4000-a000-000000000002' returning id $$, 'membro: nao apaga comentario alheio');
select throws_ok($$ update public.task_comments set author_id = auth.uid() $$, '42501', null, 'membro: nao troca o autor do comentario');
select throws_ok(format($$ insert into public.task_activity (task_id, actor_id, verb) values ('e0000000-0000-4000-a000-000000000001', %L, 'x') $$, t.uid('membro')), '42501', null, 'membro: nao grava atividade');
select throws_ok($$ delete from public.task_activity $$, '42501', null, 'membro: nao apaga atividade');
select throws_ok($$ insert into public.page_versions (page_id, version, title, content_md) values ('10000000-0000-4000-a000-000000000001', 2, 'x', '') $$, '42501', null, 'membro: nao forja historico de pagina');
select lives_ok(format($$ insert into public.task_assignees (task_id, user_id, assigned_by) values ('e0000000-0000-4000-a000-000000000001', %L, auth.uid()) $$, t.uid('leitor')), 'membro: atribui a quem esta no projeto');
select throws_ok(format($$ insert into public.task_assignees (task_id, user_id, assigned_by) values ('e0000000-0000-4000-a000-000000000001', %L, auth.uid()) $$, t.uid('fora')), '42501', null, 'membro: nao atribui a quem esta fora do projeto');
select throws_ok($$ insert into public.task_labels (task_id, label_id) values ('e0000000-0000-4000-a000-000000000001', 'd0000000-0000-4000-a000-000000000002') $$, '42501', null, 'membro: nao usa label de outro projeto');
select lives_ok($$ insert into public.pages (project_id, title, created_by) values ('c0000000-0000-4000-a000-000000000001', 'Nova', auth.uid()) $$, 'membro: cria pagina');
select throws_ok($$ update public.pages set version = 99 $$, '42501', null, 'membro: nao altera a versao da pagina');
select throws_ok($$ insert into public.notifications (user_id, type) values (auth.uid(), 'x') $$, '42501', null, 'membro: nao cria notificacao');
select isnt_empty($$ update public.notifications set read_at = now() returning id $$, 'membro: marca a propria notificacao como lida');
select throws_ok($$ update public.notifications set user_id = auth.uid() $$, '42501', null, 'membro: nao troca o dono da notificacao');
select isnt_empty($$ update public.notification_preferences set daily_digest = true returning user_id $$, 'membro: muda a propria preferencia');
select is((select count(*) from public.notification_preferences), 1::bigint, 'membro: nao enxerga preferencia alheia');
select isnt_empty($$ update public.profiles set full_name = 'Novo nome' where id = auth.uid() returning id $$, 'membro: edita o proprio nome');
select is_empty(format($$ update public.profiles set full_name = 'x' where id = %L returning id $$, t.uid('dono')), 'membro: nao edita perfil alheio');
select throws_ok($$ update public.profiles set email = 'novo@teste.test' where id = auth.uid() $$, '42501', null, 'ninguem troca o e-mail do perfil (evita roubar convite)');

-- ---------------------------------------------------------------------------
-- Integridade entre projetos
-- ---------------------------------------------------------------------------
select t.logout();
select throws_ok($$ update public.tasks set state_id = (select id from public.states where project_id = 'c0000000-0000-4000-a000-000000000002' limit 1) where sequence_id = 1 $$,
  '23514', null, 'task nao aceita estado de outro projeto');
select throws_ok($$ update public.tasks set parent_id = id where sequence_id = 1 $$, '23514', null, 'task nao e mae de si mesma');

-- ---------------------------------------------------------------------------
-- Papeis de workspace
-- ---------------------------------------------------------------------------
select t.login(t.uid('admin'));
select is(t.linhas('tasks'), 2::bigint, 'admin do workspace ve o projeto sem estar nele');
select lives_ok($$ insert into public.projects (workspace_id, name, identifier, created_by) values ('b0000000-0000-4000-a000-000000000001', 'Novo', 'NOV', auth.uid()) $$, 'admin: cria projeto');
select is((select count(*) from public.states where project_id = (select id from public.projects where identifier = 'NOV')), 7::bigint, 'projeto novo nasce com os estados padrao');
select is((select role::text from public.project_members where user_id = auth.uid()), 'admin', 'quem cria vira admin do projeto');
select lives_ok($$ insert into public.labels (project_id, name) values ('c0000000-0000-4000-a000-000000000001', 'admin') $$, 'admin: gerencia labels de qualquer projeto');
select lives_ok($$ insert into public.invitations (workspace_id, email, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'membro-novo@teste.test', auth.uid()) $$, 'admin: convida membro');
select throws_ok($$ insert into public.invitations (workspace_id, email, role, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'x@teste.test', 'owner', auth.uid()) $$, '42501', null, 'admin: nao convida dono');
select throws_ok($$ update public.invitations set role = 'owner' $$, '42501', null, 'admin: nao promove convite a dono');
select is_empty($$ update public.workspace_members set role = 'admin' returning user_id $$, 'admin: nao muda papeis');
select is_empty($$ delete from public.workspace_members where role = 'owner' returning user_id $$, 'admin: nao remove o dono');
select is_empty($$ delete from public.projects returning id $$, 'admin: nao apaga projeto (so o dono)');
select throws_ok(format($$ insert into public.workspace_members (workspace_id, user_id, role) values ('b0000000-0000-4000-a000-000000000001', %L, 'owner') $$, t.uid('externo')), '42501', null, 'admin: nao adiciona dono');

select t.logout();
select t.login(t.uid('externo'));
select throws_ok($$ insert into public.invitations (workspace_id, email, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'x@teste.test', auth.uid()) $$, '42501', null, 'admin de outro workspace nao convida aqui');
select is_empty($$ update public.workspaces set name = 'x' where id = 'b0000000-0000-4000-a000-000000000001' returning id $$, 'dono de outro workspace nao edita este');
select throws_ok($$ insert into public.projects (workspace_id, name, identifier, created_by) values ('b0000000-0000-4000-a000-000000000001', 'x', 'YY', auth.uid()) $$, '42501', null, 'dono de outro workspace nao cria projeto aqui');

select t.logout();
select t.login(t.uid('dono'));
select throws_ok(format($$ insert into public.project_members (project_id, user_id) values ('c0000000-0000-4000-a000-000000000001', %L) $$, t.uid('externo')), '42501', null, 'dono: quem esta fora do workspace nao entra no projeto');
select lives_ok($$ insert into public.invitations (workspace_id, email, role, invited_by) values ('b0000000-0000-4000-a000-000000000001', 'dono-novo@teste.test', 'owner', auth.uid()) $$, 'dono: convida outro dono');
select throws_ok($$ update public.workspace_members set role = 'admin' where user_id = auth.uid() $$, '23514', null, 'o unico dono nao se rebaixa');
select throws_ok($$ delete from public.workspace_members where user_id = auth.uid() $$, '23514', null, 'o unico dono nao sai');
select isnt_empty(format($$ update public.workspace_members set role = 'admin' where user_id = %L returning user_id $$, t.uid('leitor')), 'dono: muda papeis');
select lives_ok(format($$ delete from public.workspace_members where user_id = %L $$, t.uid('leitor')), 'dono: remove do workspace');
select is((select count(*) from public.project_members where user_id = t.uid('leitor')), 0::bigint, 'sair do workspace tira dos projetos');

select t.logout();
select t.login(t.uid('leitor'));
select is(t.linhas('tasks'), 0::bigint, 'quem saiu do workspace nao ve mais as tasks');
select is(t.linhas('projects'), 0::bigint, 'quem saiu do workspace nao ve mais o projeto');

-- Papel efetivo: linha antiga em project_members nao rebaixa nem mantem acesso
select t.logout();
insert into public.project_members (project_id, user_id, role) values ('c0000000-0000-4000-a000-000000000001', t.uid('admin'), 'viewer');
select t.login(t.uid('admin'));
select isnt_empty($$ update public.tasks set title = 'Admin edita' where sequence_id = 1 returning id $$, 'admin do workspace segue admin mesmo com linha de viewer');
select t.logout();
insert into public.project_members (project_id, user_id, role) values ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member');
select t.login(t.uid('leitor'));
select is(t.linhas('tasks'), 0::bigint, 'linha em project_members sem workspace nao da acesso');

select t.logout();
select * from finish();
rollback;
