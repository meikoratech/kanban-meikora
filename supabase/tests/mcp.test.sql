-- Fase 4: atividade com source e limite de taxa do MCP (migration 0006).
begin;
select plan(37);

create schema t;
grant usage on schema t to authenticated;

create function t.login(u uuid, cliente text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', u, 'role', 'authenticated')
      || case when cliente is null then '{}'::jsonb else jsonb_build_object('client_id', cliente) end)::text, true);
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
grant execute on function t.uid(text), t.estado(text) to authenticated;

insert into auth.users (id, email, raw_user_meta_data)
select t.uid(n), n || '@mcp.test', jsonb_build_object('full_name', initcap(n))
  from unnest(array['dono','membro','leitor','fora']) n;
insert into public.workspaces (id, name, slug) values ('b0000000-0000-4000-a000-000000000001', 'W', 'w-mcp');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('fora'), 'member');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'Site', 'MCP');
insert into public.project_members (project_id, user_id, role) values
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');

create view t.atividade as
  select a.source, a.verb, a.field, a.old_value, a.new_value, a.actor_id
    from public.task_activity a order by a.id desc limit 1;
grant select on t.atividade to authenticated;

-- ---------------------------------------------------------------------------
-- Atividade: o source vem do claim client_id do token
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'), 'claude');
insert into public.tasks (id, project_id, sequence_id, title, state_id) values
  ('e0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', 0, 'Pelo Claude', t.estado('A fazer'));
select results_eq($$ select source, verb, actor_id from t.atividade $$,
  $$ values ('mcp', 'created', t.uid('membro')) $$, 'criar com client_id grava source mcp');

update public.tasks set state_id = t.estado('Em revisão') where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select source, field, old_value, new_value from t.atividade $$,
  $$ values ('mcp', 'state', 'A fazer', 'Em revisão') $$, 'mover grava os nomes dos estados, com source mcp');

update public.tasks set priority = 'high', due_date = '2026-12-01' where id = 'e0000000-0000-4000-a000-000000000001';
select is((select count(*) from public.task_activity where field in ('priority','due_date')), 2::bigint, 'uma linha por campo mudado');

select is(
  (select count(*) from (select 1 from public.tasks where id = 'e0000000-0000-4000-a000-000000000001') x), 1::bigint, 'task segue visivel');

create temp table antes on commit drop as select count(*) as n from public.task_activity;
grant all on antes to authenticated;
update public.tasks set sort_order = 123 where id = 'e0000000-0000-4000-a000-000000000001';
select is((select count(*) from public.task_activity), (select n from antes), 'reordenar nao gera atividade');
update public.tasks set title = 'Pelo Claude', priority = 'high' where id = 'e0000000-0000-4000-a000-000000000001';
select is((select count(*) from public.task_activity), (select n from antes), 'mesmo valor nao gera atividade');

update public.tasks set description_md = 'texto longo' where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select field, old_value, new_value from t.atividade $$,
  $$ values ('description'::text, null::text, null::text) $$, 'descricao registra a mudanca, sem guardar o texto');

insert into public.task_assignees (task_id, user_id) values ('e0000000-0000-4000-a000-000000000001', t.uid('leitor'));
select results_eq($$ select source, verb, new_value from t.atividade $$,
  $$ values ('mcp', 'assigned', 'Leitor') $$, 'atribuir grava o nome da pessoa');
delete from public.task_assignees where task_id = 'e0000000-0000-4000-a000-000000000001' and user_id = t.uid('leitor');
select results_eq($$ select source, verb, old_value from t.atividade $$,
  $$ values ('mcp', 'unassigned', 'Leitor') $$, 'tirar grava o nome da pessoa');

update public.tasks set archived_at = now() where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select verb from t.atividade $$, $$ values ('archived') $$, 'arquivar');
update public.tasks set archived_at = null where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select verb from t.atividade $$, $$ values ('unarchived') $$, 'restaurar');

select t.login(t.uid('membro'));
update public.tasks set title = 'Pela web' where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select source, field, old_value, new_value from t.atividade $$,
  $$ values ('web', 'title', 'Pelo Claude', 'Pela web') $$, 'sem client_id: source web');

select t.logout();
update public.tasks set title = 'Pelo sistema' where id = 'e0000000-0000-4000-a000-000000000001';
select results_eq($$ select source, actor_id from t.atividade $$,
  $$ values ('system', null::uuid) $$, 'sem usuario: source system');

-- Quem le e quem nao le
select t.login(t.uid('fora'), 'claude');
select is((select count(*) from public.task_activity), 0::bigint, 'fora do projeto: nao ve atividade');
select is((select count(*) from public.tasks), 0::bigint, 'fora do projeto: nao ve tasks');
select is_empty($$ update public.tasks set title = 'x' returning id $$, 'fora do projeto: update volta zero linhas');
select t.logout();
create temp table estado_a_fazer on commit drop as select t.estado('A fazer') as id;
grant select on estado_a_fazer to authenticated;
select t.login(t.uid('fora'), 'claude');
select throws_ok($$ insert into public.tasks (project_id, sequence_id, title, state_id) select 'c0000000-0000-4000-a000-000000000001', 0, 'x', id from estado_a_fazer $$,
  '42501', null, 'fora do projeto: nao cria task');

select t.login(t.uid('leitor'), 'claude');
select cmp_ok((select count(*) from public.task_activity), '>', 0::bigint, 'leitor: ve a atividade');
select is_empty($$ update public.tasks set title = 'x' returning id $$, 'leitor: update volta zero linhas');
select throws_ok($$ update public.task_activity set source = 'web' $$, '42501', null, 'leitor: nao forja atividade');

-- Apagar em cascata nao pode esbarrar na atividade
select t.login(t.uid('membro'), 'claude');
insert into public.task_assignees (task_id, user_id) values ('e0000000-0000-4000-a000-000000000001', t.uid('membro'));
select t.logout();
select lives_ok($$ delete from public.tasks where id = 'e0000000-0000-4000-a000-000000000001' $$, 'apagar task com responsavel funciona');
select is((select count(*) from public.task_activity where task_id = 'e0000000-0000-4000-a000-000000000001'), 0::bigint, 'atividade vai junto');

-- ---------------------------------------------------------------------------
-- Comentarios
-- ---------------------------------------------------------------------------

insert into public.tasks (id, project_id, sequence_id, title, state_id, created_by, updated_at) values
  ('e0000000-0000-4000-a000-000000000002', 'c0000000-0000-4000-a000-000000000001', 0, 'Comentada', t.estado('A fazer'), t.uid('dono'), '2020-01-01');
select t.login(t.uid('membro'), 'claude');
select lives_ok($$ insert into public.task_comments (task_id, body_md) values ('e0000000-0000-4000-a000-000000000002', 'Oi') $$, 'autor vem do banco');
select is((select author_id from public.task_comments where task_id = 'e0000000-0000-4000-a000-000000000002'), t.uid('membro'), 'autor e quem comentou');
select cmp_ok((select updated_at from public.tasks where id = 'e0000000-0000-4000-a000-000000000002'), '>', '2020-01-02'::timestamptz, 'comentario toca a task para o Realtime');

-- ---------------------------------------------------------------------------
-- Limite de taxa
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'), 'claude');
select lives_ok($$ insert into public.mcp_calls default values $$, 'registra a chamada com o proprio usuario');
select throws_ok($$ select * from public.mcp_calls $$, '42501', null, 'ninguem le a tabela');
select throws_ok(format($$ insert into public.mcp_calls (user_id) values (%L) $$, t.uid('dono')), '42501', null, 'nao registra em nome de outra pessoa');
select throws_ok($$ insert into public.mcp_calls (created_at) values ('2000-01-01') $$, '42501', null, 'nao escolhe a data');
select throws_ok($$ delete from public.mcp_calls $$, '42501', null, 'nao apaga o contador');

do $$ begin
  for i in 2..60 loop
    insert into public.mcp_calls default values;
  end loop;
end $$;
select throws_ok($$ insert into public.mcp_calls default values $$, 'MR429', 'Limite de 60 chamadas por minuto atingido', 'a chamada 61 e recusada');

select t.login(t.uid('leitor'), 'claude');
select lives_ok($$ insert into public.mcp_calls default values $$, 'outra pessoa segue com o proprio limite');

-- Passada a janela, volta a funcionar e a tabela nao acumula.
select t.logout();
update public.mcp_calls set created_at = now() - interval '61 seconds' where user_id = t.uid('membro');
select t.login(t.uid('membro'), 'claude');
select lives_ok($$ insert into public.mcp_calls default values $$, 'depois de um minuto, libera');
select t.logout();
select is((select count(*) from public.mcp_calls where user_id = t.uid('membro')), 1::bigint, 'chamadas antigas saem da tabela');

select is(has_function_privilege('authenticated', 'app_private.mcp_rate_limit()', 'execute'), false, 'funcao do limite nao e executavel pela API');
select is(has_function_privilege('anon', 'app_private.task_audit()', 'execute'), false, 'funcao de auditoria nao e executavel pela API');
select is(has_table_privilege('anon', 'public.mcp_calls', 'insert'), false, 'anon nao registra chamada');

select * from finish();
rollback;
