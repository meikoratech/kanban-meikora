-- Regras de tasks da fase 2 (migration 0005).
begin;
select plan(31);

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
grant execute on all functions in schema t to authenticated;

create function t.uid(nome text) returns uuid immutable language sql as $$
  select case nome
    when 'dono'   then 'a0000000-0000-4000-a000-000000000001'::uuid
    when 'membro' then 'a0000000-0000-4000-a000-000000000002'::uuid
    when 'leitor' then 'a0000000-0000-4000-a000-000000000003'::uuid
    when 'fora'   then 'a0000000-0000-4000-a000-000000000004'::uuid
  end $$;
create function t.estado(nome text) returns uuid stable language sql as $$
  select id from public.states
   where project_id = 'c0000000-0000-4000-a000-000000000001' and states.name = estado.nome $$;
create function t.task(n int) returns uuid immutable language sql as $$
  select ('e0000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function t.uid(text), t.estado(text), t.task(int) to authenticated;

insert into auth.users (id, email)
select t.uid(n), n || '@teste.test' from unnest(array['dono','membro','leitor','fora']) n;
insert into public.workspaces (id, name, slug) values ('b0000000-0000-4000-a000-000000000001', 'A', 'a');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('fora'), 'member');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'Site', 'WEB');
insert into public.project_members (project_id, user_id, role) values
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');
insert into public.labels (id, project_id, name) values
  ('d0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', 'bug');

-- ---------------------------------------------------------------------------
-- Autor por padrao e numeracao
-- ---------------------------------------------------------------------------
select t.login(t.uid('membro'));
insert into public.tasks (id, project_id, title, state_id, sort_order)
values (t.task(1), 'c0000000-0000-4000-a000-000000000001', 'Um', t.estado('A fazer'), 100),
       (t.task(2), 'c0000000-0000-4000-a000-000000000001', 'Dois', t.estado('A fazer'), 100),
       (t.task(3), 'c0000000-0000-4000-a000-000000000001', 'Tres', t.estado('A fazer'), 50);
select t.logout();

select is((select created_by from public.tasks where id = t.task(1)), t.uid('membro'), 'created_by vem do token');
select results_eq(
  $$select sequence_id from public.tasks where project_id = 'c0000000-0000-4000-a000-000000000001' order by sequence_id$$,
  $$values (1), (2), (3)$$, 'numeracao segue a ordem dos inserts');

select t.login(t.uid('membro'));
select throws_ok(
  $$insert into public.tasks (project_id, title, state_id, created_by)
    values ('c0000000-0000-4000-a000-000000000001', 'Forjada', t.estado('A fazer'), t.uid('dono'))$$,
  '42501', null, 'autor forjado continua recusado');
select t.logout();

-- ---------------------------------------------------------------------------
-- task_completed_at
-- ---------------------------------------------------------------------------
select is((select completed_at from public.tasks where id = t.task(1)), null, 'task aberta nao tem completed_at');

select t.login(t.uid('membro'));
update public.tasks set state_id = t.estado('Concluída') where id = t.task(1);
select t.logout();
select isnt((select completed_at from public.tasks where id = t.task(1)), null, 'entrar em concluida preenche');

update public.tasks set completed_at = '2020-01-01' where id = t.task(1);
update public.tasks set state_id = t.estado('Concluída'), title = 'Um' where id = t.task(1);
select is((select completed_at from public.tasks where id = t.task(1)), '2020-01-01'::timestamptz,
  'continuar em concluida mantem a data');

select t.login(t.uid('membro'));
update public.tasks set state_id = t.estado('Em andamento') where id = t.task(1);
select t.logout();
select is((select completed_at from public.tasks where id = t.task(1)), null, 'sair de concluida limpa');

update public.tasks set state_id = t.estado('Cancelada') where id = t.task(1);
select is((select completed_at from public.tasks where id = t.task(1)), null, 'cancelada nao conta como concluida');

select t.login(t.uid('membro'));
insert into public.tasks (id, project_id, title, state_id, completed_at)
values (t.task(4), 'c0000000-0000-4000-a000-000000000001', 'Ja feita', t.estado('Concluída'), '2000-01-01');
insert into public.tasks (id, project_id, title, state_id, completed_at)
values (t.task(5), 'c0000000-0000-4000-a000-000000000001', 'Aberta', t.estado('A fazer'), '2000-01-01');
select t.logout();
select isnt((select completed_at from public.tasks where id = t.task(4)), '2000-01-01'::timestamptz,
  'nascer concluida ignora a data enviada');
select isnt((select completed_at from public.tasks where id = t.task(4)), null, 'nascer concluida preenche');
select is((select completed_at from public.tasks where id = t.task(5)), null, 'nascer aberta ignora a data enviada');

update public.states set "group" = 'started' where id = t.estado('Concluída');
select is((select completed_at from public.tasks where id = t.task(4)), null, 'estado sair do grupo limpa as tasks');
update public.states set "group" = 'completed' where id = t.estado('Concluída');
select isnt((select completed_at from public.tasks where id = t.task(4)), null, 'estado entrar no grupo preenche as tasks');

select t.login(t.uid('membro'));
select throws_ok(
  $$update public.tasks set completed_at = now() where id = t.task(2)$$,
  '42501', null, 'completed_at nao pode ser escrito direto');
select t.logout();

-- ---------------------------------------------------------------------------
-- rebalance_column
-- ---------------------------------------------------------------------------
delete from public.tasks where id in (t.task(4), t.task(5));
update public.tasks set state_id = t.estado('A fazer'), sort_order = 1000 where id = t.task(1);
update public.tasks set sort_order = 2000 where id = t.task(2);
update public.tasks set sort_order = 3000 where id = t.task(3);
insert into public.tasks (id, project_id, title, state_id, sort_order, archived_at)
values (t.task(6), 'c0000000-0000-4000-a000-000000000001', 'Arquivada', t.estado('A fazer'), 1500, now());

select ok(not has_function_privilege('authenticated', 'app_private.rebalance_column(uuid, uuid)', 'execute'),
  'rebalance_column fica fora da API');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private' and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname not in ('is_workspace_member','is_workspace_admin','is_workspace_owner','shares_workspace_with',
        'project_role_for','project_role_of','can_read_project','can_write_project','is_project_admin','can_read_task',
        'can_write_task','can_read_page','can_be_assigned','label_matches_task','can_join_project','attachment_task',
        'can_read_email_of','can_read_email_event','mfa_satisfied','logo_project')),
  '{}'::text[], 'authenticated so executa as funcoes usadas em policies');

select t.login(t.uid('membro'));
update public.tasks set sort_order = 1500 where id = t.task(3);
select t.logout();
select results_eq(
  $$select id, sort_order from public.tasks
     where state_id = t.estado('A fazer') and archived_at is null order by sort_order$$,
  $$values (t.task(1), 1000::float8), (t.task(3), 1500::float8), (t.task(2), 2000::float8)$$,
  'com folga, mover so grava a media');

select t.login(t.uid('membro'));
update public.tasks set sort_order = 1000.0000001 where id = t.task(2);
select t.logout();
select results_eq(
  $$select id, sort_order from public.tasks
     where state_id = t.estado('A fazer') and archived_at is null order by sort_order$$,
  $$values (t.task(1), 65535::float8), (t.task(2), 131070::float8), (t.task(3), 196605::float8)$$,
  'sem folga, renumera com passo 65535 e preserva a ordem');
select is((select sort_order from public.tasks where id = t.task(6)), 1500::float8, 'nao mexe nas arquivadas');

select t.login(t.uid('membro'));
update public.tasks set sort_order = 65535 where id = t.task(3);
select t.logout();
select results_eq(
  $$select id, sort_order from public.tasks
     where state_id = t.estado('A fazer') and archived_at is null order by sort_order$$,
  $$values (t.task(1), 65535::float8), (t.task(3), 131070::float8), (t.task(2), 196605::float8)$$,
  'empate decide pelo numero da task');

-- A coluna de destino tambem e verificada ao trocar de estado.
update public.tasks set sort_order = 65535 where id = t.task(1);
update public.tasks set sort_order = 10 where id = t.task(3);
update public.tasks set state_id = t.estado('Em andamento'), sort_order = 10 where id = t.task(3);
insert into public.tasks (id, project_id, title, state_id, sort_order)
values (t.task(7), 'c0000000-0000-4000-a000-000000000001', 'Sete', t.estado('Em andamento'), 10);
select is((select sort_order from public.tasks where id = t.task(7)), 131070::float8, 'insert em empate renumera a coluna');
delete from public.tasks where id = t.task(7);

-- ---------------------------------------------------------------------------
-- Estado padrao
-- ---------------------------------------------------------------------------
select t.login(t.uid('dono'));
update public.states set is_default = true where id = t.estado('Backlog');
select t.logout();
select results_eq(
  $$select name from public.states
     where project_id = 'c0000000-0000-4000-a000-000000000001' and is_default$$,
  $$values ('Backlog')$$, 'marcar padrao desmarca o anterior');

-- ---------------------------------------------------------------------------
-- Sub-tasks com um nivel
-- ---------------------------------------------------------------------------
select t.login(t.uid('membro'));
update public.tasks set parent_id = t.task(1) where id = t.task(2);
select is((select parent_id from public.tasks where id = t.task(2)), t.task(1), 'sub-task aceita');
select throws_ok(
  $$update public.tasks set parent_id = t.task(2) where id = t.task(3)$$,
  '23514', null, 'sub-task nao tem sub-task');
select throws_ok(
  $$update public.tasks set parent_id = t.task(3) where id = t.task(1)$$,
  '23514', null, 'task com filhas nao vira sub-task');
select throws_ok(
  $$update public.tasks set parent_id = t.task(2) where id = t.task(1)$$,
  '23514', null, 'nao ha ciclo entre mae e filha');
select t.logout();

-- ---------------------------------------------------------------------------
-- Responsaveis e labels tocam a task, e isso alimenta o Realtime
-- ---------------------------------------------------------------------------
update public.tasks set updated_at = '2020-01-01' where id = t.task(3);
alter table public.tasks disable trigger tasks_set_updated_at;
update public.tasks set updated_at = '2020-01-01' where id = t.task(3);
alter table public.tasks enable trigger tasks_set_updated_at;

select t.login(t.uid('membro'));
insert into public.task_assignees (task_id, user_id) values (t.task(3), t.uid('membro'));
select t.logout();
select isnt((select updated_at from public.tasks where id = t.task(3)), '2020-01-01'::timestamptz,
  'adicionar responsavel toca a task');
select is((select assigned_by from public.task_assignees where task_id = t.task(3)), t.uid('membro'),
  'assigned_by vem do token');

alter table public.tasks disable trigger tasks_set_updated_at;
update public.tasks set updated_at = '2020-01-01' where id = t.task(3);
alter table public.tasks enable trigger tasks_set_updated_at;
select t.login(t.uid('membro'));
insert into public.task_labels (task_id, label_id) values (t.task(3), 'd0000000-0000-4000-a000-000000000001');
select t.logout();
select isnt((select updated_at from public.tasks where id = t.task(3)), '2020-01-01'::timestamptz,
  'adicionar label toca a task');

-- Quem sai do projeto deixa de ser responsavel. Admin do workspace segue com acesso.
insert into public.project_members (project_id, user_id, role)
values ('c0000000-0000-4000-a000-000000000001', t.uid('dono'), 'member');
insert into public.task_assignees (task_id, user_id) values (t.task(3), t.uid('dono'));
delete from public.project_members where user_id = t.uid('dono');
delete from public.project_members where user_id = t.uid('membro');
select results_eq(
  $$select user_id from public.task_assignees where task_id = t.task(3)$$,
  array[t.uid('dono')], 'sair do projeto tira a responsabilidade, salvo admin do workspace');

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'),
  1, 'tasks esta na publicacao do Realtime');

select * from finish();
rollback;
