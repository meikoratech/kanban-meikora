-- Fase 5: comentarios, mencoes, notificacoes, atividade e anexos (migration 0007).
begin;
select plan(47);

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
    when 'dono'   then 'a1000000-0000-4000-a000-000000000001'::uuid
    when 'membro' then 'a1000000-0000-4000-a000-000000000002'::uuid
    when 'leitor' then 'a1000000-0000-4000-a000-000000000003'::uuid
    when 'fora'   then 'a1000000-0000-4000-a000-000000000004'::uuid
    when 'ana'    then 'a1000000-0000-4000-a000-000000000005'::uuid
  end $$;
create function t.estado(nome text) returns uuid stable language sql as $$
  select id from public.states
   where project_id = 'c1000000-0000-4000-a000-000000000001' and states.name = estado.nome $$;
-- Mencao no formato que o editor grava.
create function t.cita(nome text) returns text immutable language sql as $$
  select format('[@%s](mention:%s)', initcap(nome), t.uid(nome)) $$;
grant execute on function t.uid(text), t.estado(text), t.cita(text) to authenticated;

insert into auth.users (id, email, raw_user_meta_data)
select t.uid(n), n || '@detalhe.test', jsonb_build_object('full_name', initcap(n))
  from unnest(array['dono','membro','leitor','fora','ana']) n;
insert into public.workspaces (id, name, slug) values ('b1000000-0000-4000-a000-000000000001', 'W', 'w-detalhe');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b1000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b1000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b1000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b1000000-0000-4000-a000-000000000001', t.uid('fora'), 'member'),
  ('b1000000-0000-4000-a000-000000000001', t.uid('ana'), 'member');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c1000000-0000-4000-a000-000000000001', 'b1000000-0000-4000-a000-000000000001', 'Site', 'DET');
insert into public.project_members (project_id, user_id, role) values
  ('c1000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c1000000-0000-4000-a000-000000000001', t.uid('ana'), 'member'),
  ('c1000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');
insert into public.labels (id, project_id, name) values
  ('d1000000-0000-4000-a000-000000000001', 'c1000000-0000-4000-a000-000000000001', 'Bug');
insert into public.tasks (id, project_id, sequence_id, title, state_id, created_by) values
  ('e1000000-0000-4000-a000-000000000001', 'c1000000-0000-4000-a000-000000000001', 0, 'Detalhe', t.estado('A fazer'), t.uid('dono')),
  ('e1000000-0000-4000-a000-000000000002', 'c1000000-0000-4000-a000-000000000001', 0, 'Outra', t.estado('A fazer'), t.uid('dono'));

-- Isola das notificacoes que ja existirem no banco local. O rollback devolve.
delete from public.notifications;

create view t.avisos as
  select n.user_id, n.type, n.actor_id, n.payload from public.notifications n;
grant select on t.avisos to authenticated;
create view t.atividade as
  select a.source, a.verb, a.field, a.old_value, a.new_value
    from public.task_activity a order by a.id desc limit 1;
grant select on t.atividade to authenticated;

-- ---------------------------------------------------------------------------
-- Canal do comentario
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
insert into public.task_comments (id, task_id, body_md, source)
values ('f1000000-0000-4000-a000-000000000001', 'e1000000-0000-4000-a000-000000000001', 'Pela web', 'mcp');
select is((select source from public.task_comments where id = 'f1000000-0000-4000-a000-000000000001'), 'web',
  'comentario pela web grava web, mesmo pedindo outro valor');

select t.login(t.uid('membro'), 'claude');
insert into public.task_comments (id, task_id, body_md)
values ('f1000000-0000-4000-a000-000000000002', 'e1000000-0000-4000-a000-000000000001', 'Pelo Claude');
select is((select source from public.task_comments where id = 'f1000000-0000-4000-a000-000000000002'), 'mcp',
  'comentario com client_id grava mcp');

select t.login(t.uid('membro'));
update public.task_comments set body_md = 'Editado', edited_at = '2000-01-01'
 where id = 'f1000000-0000-4000-a000-000000000002';
select results_eq($$ select source, edited_at > now() - interval '1 minute' from public.task_comments where id = 'f1000000-0000-4000-a000-000000000002' $$,
  $$ values ('mcp', true) $$, 'editar mantem o canal e o banco marca edited_at');

select t.logout();
select is((select count(*) from public.notifications), 0::bigint, 'comentario sem mencao e sem responsavel nao avisa ninguem');

-- ---------------------------------------------------------------------------
-- Mencoes
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
insert into public.task_comments (id, task_id, body_md)
select 'f1000000-0000-4000-a000-000000000003', 'e1000000-0000-4000-a000-000000000001',
       'Oi ' || t.cita('ana') || ', ' || t.cita('fora') || ' e ' || t.cita('membro') || ' ' || t.cita('ana');
select t.logout();
select results_eq($$ select user_id, type, actor_id from t.avisos $$,
  $$ values (t.uid('ana'), 'mentioned', t.uid('membro')) $$,
  'mencao avisa so a pessoa citada com acesso, uma vez, e nao o autor');
select is((select payload ->> 'excerpt' from public.notifications where user_id = t.uid('ana')),
  'Oi @Ana, @Fora e @Membro @Ana', 'o trecho mostra @Nome, sem a sintaxe');
select is((select payload ->> 'comment_id' from public.notifications where user_id = t.uid('ana')),
  'f1000000-0000-4000-a000-000000000003', 'o aviso aponta o comentario');

select t.login(t.uid('membro'));
update public.task_comments set body_md = body_md || ' ' || t.cita('leitor')
 where id = 'f1000000-0000-4000-a000-000000000003';
select t.logout();
select results_eq($$ select user_id, count(*) from t.avisos group by user_id order by user_id $$,
  $$ values (t.uid('leitor'), 1::bigint), (t.uid('ana'), 1::bigint) $$,
  'editar avisa so quem entrou agora na mencao');

select t.login(t.uid('membro'), 'claude');
insert into public.task_comments (task_id, body_md) select 'e1000000-0000-4000-a000-000000000001', 'Pelo Claude ' || t.cita('dono');
select t.logout();
select is((select count(*) from public.notifications where user_id = t.uid('dono') and type = 'mentioned'), 1::bigint,
  'mencao feita pelo MCP tambem avisa');

-- ---------------------------------------------------------------------------
-- Atribuicao, comentario e estado
-- ---------------------------------------------------------------------------

delete from public.notifications;
select t.login(t.uid('membro'));
insert into public.task_assignees (task_id, user_id) values
  ('e1000000-0000-4000-a000-000000000002', t.uid('ana')),
  ('e1000000-0000-4000-a000-000000000002', t.uid('membro'));
select t.logout();
select results_eq($$ select user_id, type, actor_id from t.avisos $$,
  $$ values (t.uid('ana'), 'assigned', t.uid('membro')) $$, 'atribuir avisa a pessoa, mas nao quem se atribuiu');

delete from public.notifications;
select t.login(t.uid('dono'));
insert into public.task_assignees (task_id, user_id) values ('e1000000-0000-4000-a000-000000000002', t.uid('leitor'));
select t.logout();
delete from public.notifications;
select t.login(t.uid('membro'));
insert into public.task_comments (task_id, body_md) select 'e1000000-0000-4000-a000-000000000002', 'Vejam ' || t.cita('ana');
select t.logout();
select results_eq($$ select user_id, type from t.avisos order by type, user_id $$,
  $$ values (t.uid('leitor'), 'commented'), (t.uid('ana'), 'mentioned') $$,
  'comentario avisa os responsaveis; quem foi citado recebe so a mencao, e o autor nada');

delete from public.notifications;
select t.login(t.uid('ana'), 'claude');
update public.tasks set state_id = t.estado('Em andamento') where id = 'e1000000-0000-4000-a000-000000000002';
select t.logout();
select results_eq($$ select user_id, type, payload ->> 'state' from t.avisos order by user_id $$,
  $$ values (t.uid('dono'), 'state_changed', 'Em andamento'), (t.uid('membro'), 'state_changed', 'Em andamento'),
            (t.uid('leitor'), 'state_changed', 'Em andamento') $$,
  'mudar o estado avisa os outros responsaveis e quem criou a task (fase 6)');

delete from public.notifications;
select t.login(t.uid('ana'));
update public.tasks set sort_order = 99, title = 'Outra, renomeada' where id = 'e1000000-0000-4000-a000-000000000002';
select t.logout();
select is((select count(*) from public.notifications), 0::bigint, 'reordenar e renomear nao avisam');

-- ---------------------------------------------------------------------------
-- Quem le e quem mexe nas notificacoes
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
insert into public.task_comments (task_id, body_md) select 'e1000000-0000-4000-a000-000000000002', t.cita('ana') || ' ' || t.cita('leitor');
select t.login(t.uid('ana'));
select results_eq($$ select user_id from public.notifications $$, $$ values (t.uid('ana')) $$, 'cada pessoa ve so as proprias');
select isnt_empty($$ update public.notifications set read_at = now() returning id $$, 'marca como lida');
select throws_ok($$ update public.notifications set type = 'assigned' $$, '42501', null, 'nao muda o tipo');
select throws_ok($$ update public.notifications set user_id = t.uid('membro') $$, '42501', null, 'nao passa o aviso para outra pessoa');
select throws_ok(format($$ insert into public.notifications (user_id, type) values (%L, 'mentioned') $$, t.uid('leitor')),
  '42501', null, 'ninguem cria notificacao pela API');
select t.login(t.uid('membro'));
select is_empty($$ update public.notifications set read_at = now() returning id $$, 'nao marca a de outra pessoa');
select is_empty($$ delete from public.notifications returning id $$, 'nao apaga a de outra pessoa');
select t.login(t.uid('leitor'));
select isnt_empty($$ delete from public.notifications returning id $$, 'apaga a propria');
select t.logout();

-- ---------------------------------------------------------------------------
-- Atividade de labels
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'), 'claude');
insert into public.task_labels (task_id, label_id) values ('e1000000-0000-4000-a000-000000000001', 'd1000000-0000-4000-a000-000000000001');
select results_eq($$ select source, verb, field, old_value, new_value from t.atividade $$,
  $$ values ('mcp', 'labeled', 'label', null::text, 'Bug') $$, 'por label grava o nome e o canal');
select t.login(t.uid('membro'));
delete from public.task_labels where task_id = 'e1000000-0000-4000-a000-000000000001';
select results_eq($$ select source, verb, old_value from t.atividade $$,
  $$ values ('web', 'unlabeled', 'Bug') $$, 'tirar label grava o nome');
select t.logout();
insert into public.task_labels (task_id, label_id) values ('e1000000-0000-4000-a000-000000000002', 'd1000000-0000-4000-a000-000000000001');
create temp table antes on commit drop as select count(*) as n from public.task_activity;
select lives_ok($$ delete from public.labels where id = 'd1000000-0000-4000-a000-000000000001' $$, 'apagar label em uso funciona');
select is((select count(*) from public.task_activity), (select n from antes), 'apagar a label nao gera atividade solta');

-- ---------------------------------------------------------------------------
-- Anexos: bucket, policies do Storage e a linha em task_attachments
-- ---------------------------------------------------------------------------

select results_eq($$ select public, file_size_limit from storage.buckets where id = 'attachments' $$,
  $$ values (false, 26214400::bigint) $$, 'bucket de anexos e privado, com limite de 25 MB');

select t.login(t.uid('membro'));
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values
  ('attachments', 'e1000000-0000-4000-a000-000000000001/um', '{"size": 10, "mimetype": "text/plain"}') $$,
  'membro envia arquivo para a pasta da task');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('attachments', 'qualquer/coisa') $$,
  '42501', null, 'caminho fora do formato e recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('attachments', 'e1000000-0000-4000-a000-000000000001/a/b') $$,
  '42501', null, 'subpasta e recusada');
select t.login(t.uid('leitor'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('attachments', 'e1000000-0000-4000-a000-000000000001/dois') $$,
  '42501', null, 'leitor nao envia arquivo');
select is((select count(*) from storage.objects where bucket_id = 'attachments'), 1::bigint, 'leitor ve o arquivo');
select t.login(t.uid('fora'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('attachments', 'e1000000-0000-4000-a000-000000000001/tres') $$,
  '42501', null, 'fora do projeto nao envia arquivo');
select is((select count(*) from storage.objects where bucket_id = 'attachments'), 0::bigint, 'fora do projeto nao ve o arquivo');

select t.login(t.uid('membro'));
select throws_ok($$ insert into public.task_attachments (task_id, storage_path, file_name) values
  ('e1000000-0000-4000-a000-000000000001', 'e1000000-0000-4000-a000-000000000001/nunca-enviado', 'x.txt') $$,
  '23514', 'O arquivo não foi enviado', 'linha sem arquivo enviado e recusada');
select throws_ok($$ insert into public.task_attachments (task_id, storage_path, file_name) values
  ('e1000000-0000-4000-a000-000000000002', 'e1000000-0000-4000-a000-000000000001/um', 'x.txt') $$,
  '23514', 'O arquivo não está na pasta da task', 'arquivo de outra task e recusado');
select lives_ok($$ insert into public.task_attachments (task_id, storage_path, file_name, size_bytes, uploaded_by) values
  ('e1000000-0000-4000-a000-000000000001', 'e1000000-0000-4000-a000-000000000001/um', 'nota.txt', 1, t.uid('dono')) $$,
  'anexa o arquivo enviado');
select results_eq($$ select size_bytes, mime_type, uploaded_by from public.task_attachments $$,
  $$ values (10::bigint, 'text/plain', t.uid('membro')) $$, 'tamanho, tipo e autor vem do banco');
select results_eq($$ select verb, field, new_value from t.atividade $$,
  $$ values ('attached', 'attachment', 'nota.txt') $$, 'anexar gera atividade');

select t.login(t.uid('fora'));
select is((select count(*) from public.task_attachments), 0::bigint, 'fora do projeto nao ve o anexo');
select t.login(t.uid('leitor'));
select is((select count(*) from public.task_attachments), 1::bigint, 'leitor ve o anexo');
select is_empty($$ delete from public.task_attachments returning id $$, 'leitor nao tira o anexo');
select t.login(t.uid('membro'));
delete from public.task_attachments;
select results_eq($$ select verb, old_value from t.atividade $$, $$ values ('detached', 'nota.txt') $$, 'tirar o anexo gera atividade');
select t.logout();

-- ---------------------------------------------------------------------------
-- Privilegios e Realtime
-- ---------------------------------------------------------------------------

select is(has_function_privilege('authenticated', 'app_private.notify_comment()', 'execute'), false, 'trigger de aviso fora da API');
select is(has_function_privilege('authenticated', 'app_private.mentioned_ids(text)', 'execute'), false, 'leitura de mencoes fora da API');
select is(has_function_privilege('anon', 'app_private.attachment_task(text)', 'execute'), false, 'anon nao usa a funcao da policy');
select is(app_private.attachment_task('../e1000000-0000-4000-a000-000000000001/x'), null, 'caminho estranho nao vira task');
select isnt_empty($$ select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications' $$,
  'notificacoes vao pelo Realtime');

select * from finish();
rollback;
