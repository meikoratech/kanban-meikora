-- Fase 7: paginas, versao, historico, arvore e Visao geral (migration 0009).
begin;
select plan(54);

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
    when 'dono'   then 'a7000000-0000-4000-a000-000000000001'::uuid
    when 'membro' then 'a7000000-0000-4000-a000-000000000002'::uuid
    when 'leitor' then 'a7000000-0000-4000-a000-000000000003'::uuid
    when 'fora'   then 'a7000000-0000-4000-a000-000000000004'::uuid
    when 'ana'    then 'a7000000-0000-4000-a000-000000000005'::uuid
  end $$;
create function t.pg(n int) returns uuid immutable language sql as $$
  select ('17000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function t.uid(text), t.pg(int) to authenticated;

insert into auth.users (id, email, raw_user_meta_data)
select t.uid(n), n || '@docs.test', jsonb_build_object('full_name', initcap(n))
  from unnest(array['dono','membro','leitor','fora','ana']) n;
insert into public.workspaces (id, name, slug) values ('b7000000-0000-4000-a000-000000000001', 'W', 'w-docs');
insert into public.workspace_members (workspace_id, user_id, role)
select 'b7000000-0000-4000-a000-000000000001', t.uid(n), case when n = 'dono' then 'owner' else 'member' end::public.workspace_role
  from unnest(array['dono','membro','leitor','fora','ana']) n;

-- Isola das notificacoes e e-mails que ja existirem no banco local. O rollback devolve.
delete from public.notifications;
delete from public.email_outbox;

-- ---------------------------------------------------------------------------
-- Visao geral
-- ---------------------------------------------------------------------------

select t.login(t.uid('dono'));
insert into public.projects (id, workspace_id, name, identifier, created_by) values
  ('c7000000-0000-4000-a000-000000000001', 'b7000000-0000-4000-a000-000000000001', 'Docs', 'DOC', t.uid('dono')),
  ('c7000000-0000-4000-a000-000000000002', 'b7000000-0000-4000-a000-000000000001', 'Outro', 'OUT', t.uid('dono'));
insert into public.project_members (project_id, user_id, role) values
  ('c7000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c7000000-0000-4000-a000-000000000001', t.uid('ana'), 'member'),
  ('c7000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');
select t.logout();
insert into public.pages (id, project_id, title) values (t.pg(99), 'c7000000-0000-4000-a000-000000000002', 'De outro projeto');

select results_eq(
  $$ select title, version, created_by, updated_by, updated_source, parent_id is null
       from public.pages where project_id = 'c7000000-0000-4000-a000-000000000001' $$,
  $$ values ('Visão geral', 1, t.uid('dono'), t.uid('dono'), 'web', true) $$,
  'projeto novo nasce com a Visao geral, de quem criou o projeto');
select ok((select content_md like '%## Ambientes%' and content_md like '%Não guarde senhas%'
             from public.pages where project_id = 'c7000000-0000-4000-a000-000000000001'),
  'a Visao geral vem do modelo');
select is((select count(*) from public.pages where project_id = 'c7000000-0000-4000-a000-000000000002' and title = 'Visão geral'), 1::bigint,
  'cada projeto tem a sua');
select is((select count(*) from public.page_versions v join public.pages p on p.id = v.page_id
            where p.project_id = 'c7000000-0000-4000-a000-000000000001'), 0::bigint,
  'criar nao gera snapshot');

-- ---------------------------------------------------------------------------
-- Criar: versao e autoria vem do banco
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
insert into public.pages (id, project_id, title, content_md, version, created_by, updated_by, updated_source) values
  (t.pg(1), 'c7000000-0000-4000-a000-000000000001', 'Guia', 'Primeiro texto', 50, t.uid('membro'), t.uid('dono'), 'mcp');
select results_eq($$ select version, updated_by, updated_source from public.pages where id = t.pg(1) $$,
  $$ values (1, t.uid('membro'), 'web') $$, 'versao 1, autor e canal do token, mesmo pedindo outros');

insert into public.pages (id, project_id, title) values (t.pg(3), 'c7000000-0000-4000-a000-000000000001', 'Sem autor');
select is((select created_by from public.pages where id = t.pg(3)), t.uid('membro'), 'quem cria vem do token');
select throws_ok(format($$ insert into public.pages (project_id, title, created_by) values ('c7000000-0000-4000-a000-000000000001', 'x', %L) $$, t.uid('dono')),
  '42501', null, 'nao cria pagina em nome de outra pessoa');

-- ---------------------------------------------------------------------------
-- Editar: versao, controle otimista e historico
-- ---------------------------------------------------------------------------

update public.pages set content_md = 'Segundo texto' where id = t.pg(1);
select results_eq($$ select version, updated_by, updated_source from public.pages where id = t.pg(1) $$,
  $$ values (2, t.uid('membro'), 'web') $$, 'editar o texto sobe a versao');
select results_eq($$ select version, title, content_md, saved_by, source from public.page_versions where page_id = t.pg(1) $$,
  $$ values (1, 'Guia', 'Primeiro texto', t.uid('membro'), 'web') $$,
  'primeira edicao guarda o estado anterior');

update public.pages set content_md = 'Terceiro texto' where id = t.pg(1);
update public.pages set title = 'Guia da equipe' where id = t.pg(1);
select is((select version from public.pages where id = t.pg(1)), 4, 'titulo tambem conta como versao');
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 1::bigint,
  'a mesma pessoa editando em seguida nao enche o historico');

select is_empty($$ update public.pages set content_md = 'Perdido' where id = t.pg(1) and version = 2 returning id $$,
  'salvar com versao velha volta zero linhas (conflito)');
select is((select content_md from public.pages where id = t.pg(1)), 'Terceiro texto', 'o texto de quem salvou antes fica');

update public.pages set sort_order = 9, updated_by = t.uid('dono') where id = t.pg(1);
select results_eq($$ select version, updated_by from public.pages where id = t.pg(1) $$,
  $$ values (4, t.uid('membro')) $$, 'mover nao muda a versao, e o autor nao e forjado');
select throws_ok($$ update public.pages set updated_source = 'mcp' $$, '42501', null, 'canal nao e editavel');

select t.login(t.uid('ana'));
update public.pages set content_md = 'Texto da Ana' where id = t.pg(1);
select results_eq($$ select version, content_md, saved_by from public.page_versions where page_id = t.pg(1) order by id desc limit 1 $$,
  $$ values (4, 'Terceiro texto', t.uid('membro')) $$, 'outra pessoa editando guarda o texto anterior');
select results_eq($$ select version, updated_by from public.pages where id = t.pg(1) $$,
  $$ values (5, t.uid('ana')) $$, 'quem salvou por ultimo aparece na pagina');

select t.login(t.uid('ana'), 'claude');
update public.pages set content_md = 'Claude 1' where id = t.pg(1);
update public.pages set content_md = 'Claude 2' where id = t.pg(1);
select results_eq($$ select version, content_md, source from public.page_versions where page_id = t.pg(1) order by id desc limit 2 $$,
  $$ values (6, 'Claude 1', 'mcp'), (5, 'Texto da Ana', 'web') $$, 'toda escrita do MCP pode ser desfeita');
select is((select updated_source from public.pages where id = t.pg(1)), 'mcp', 'a pagina mostra que o Claude salvou');

-- Restaurar: o texto novo e igual a um snapshot, e o estado atual entra no historico.
select t.login(t.uid('ana'));
update public.pages set content_md = 'Texto da Ana 2' where id = t.pg(1);
update public.pages set title = 'Guia', content_md = 'Primeiro texto' where id = t.pg(1);
select is((select content_md from public.page_versions where page_id = t.pg(1) order by id desc limit 1), 'Texto da Ana 2',
  'restaurar guarda o estado atual, e a restauracao se desfaz');
select t.login(t.uid('ana'));
update public.pages set content_md = 'Primeiro texto' where id = t.pg(1);
select is((select count(*) from public.page_versions where page_id = t.pg(1) and content_md = 'Primeiro texto'), 1::bigint,
  'salvar sem mudar o texto nao gera snapshot');

-- Dez minutos depois, a mesma pessoa ganha um snapshot novo.
select t.logout();
update public.page_versions set created_at = now() - interval '11 minutes' where page_id = t.pg(1);
select t.login(t.uid('ana'));
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 6::bigint, 'seis snapshots ate aqui');
update public.pages set content_md = 'Depois da pausa' where id = t.pg(1);
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 7::bigint,
  'edicao continua guarda um snapshot a cada 10 minutos');
update public.pages set content_md = 'Depois da pausa 2' where id = t.pg(1);
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 7::bigint, 'e nao a cada salvamento');

-- Pagina vazia nao gera snapshot.
insert into public.pages (id, project_id, created_by) values (t.pg(2), 'c7000000-0000-4000-a000-000000000001', auth.uid());
update public.pages set title = 'Rascunho', content_md = 'Agora tem texto' where id = t.pg(2);
select is((select count(*) from public.page_versions where page_id = t.pg(2)), 0::bigint, 'pagina vazia nao gera snapshot');

-- ---------------------------------------------------------------------------
-- Historico so leitura
-- ---------------------------------------------------------------------------

select throws_ok(format($$ insert into public.page_versions (page_id, version, title, content_md) values (%L, 9, 'x', 'x') $$, t.pg(1)),
  '42501', null, 'nao forja snapshot');
select throws_ok($$ update public.page_versions set content_md = 'x' $$, '42501', null, 'nao edita snapshot');
select throws_ok($$ delete from public.page_versions $$, '42501', null, 'nao apaga snapshot');

-- ---------------------------------------------------------------------------
-- Arvore
-- ---------------------------------------------------------------------------

insert into public.pages (id, project_id, parent_id, title, created_by) values
  (t.pg(10), 'c7000000-0000-4000-a000-000000000001', null, 'Mae', auth.uid()),
  (t.pg(11), 'c7000000-0000-4000-a000-000000000001', t.pg(10), 'Filha', auth.uid()),
  (t.pg(12), 'c7000000-0000-4000-a000-000000000001', t.pg(11), 'Neta', auth.uid()),
  (t.pg(13), 'c7000000-0000-4000-a000-000000000001', t.pg(10), 'Outra filha', auth.uid());

select throws_ok(format($$ update public.pages set parent_id = %L where id = %L $$, t.pg(12), t.pg(10)),
  '23514', null, 'nao move a pagina para dentro da propria neta');
select throws_ok(format($$ update public.pages set parent_id = %L where id = %L $$, t.pg(10), t.pg(10)),
  '23514', null, 'nao move a pagina para dentro de si');
select throws_ok(format($$ update public.pages set parent_id = %L where id = %L $$, t.pg(99), t.pg(11)),
  '23514', null, 'nao move para pagina de outro projeto');
update public.pages set parent_id = t.pg(13) where id = t.pg(12);
select is((select parent_id from public.pages where id = t.pg(12)), t.pg(13), 'move para outra mae do projeto');

-- Arquivar em cascata. A Outra filha ja estava arquivada antes e continua.
update public.pages set parent_id = t.pg(11) where id = t.pg(12);
update public.pages set archived_at = now() - interval '1 day' where id = t.pg(13);
update public.pages set archived_at = now() where id = t.pg(10);
select is((select count(*) from public.pages where id in (t.pg(10), t.pg(11), t.pg(12)) and archived_at = now()), 3::bigint,
  'arquivar leva as sub-paginas, com a mesma data');
select throws_ok(format($$ insert into public.pages (project_id, parent_id, created_by) values ('c7000000-0000-4000-a000-000000000001', %L, auth.uid()) $$, t.pg(10)),
  '23514', null, 'nao cria dentro de pagina arquivada');
select throws_ok(format($$ update public.pages set parent_id = %L where id = %L $$, t.pg(10), t.pg(2)),
  '23514', null, 'nao move para dentro de pagina arquivada');

update public.pages set archived_at = null where id = t.pg(11);
select results_eq($$ select parent_id is null, archived_at is null from public.pages where id = t.pg(11) $$,
  $$ values (true, true) $$, 'restaurar com a mae arquivada leva a pagina para a raiz');
select is((select archived_at is null from public.pages where id = t.pg(12)), true, 'e traz as sub-paginas dela');

update public.pages set parent_id = t.pg(10), archived_at = now() where id = t.pg(11);
update public.pages set archived_at = null where id = t.pg(10);
select is((select count(*) from public.pages where id in (t.pg(10), t.pg(11), t.pg(12)) and archived_at is null), 3::bigint,
  'restaurar a mae traz o que foi arquivado com ela');
select is((select archived_at is not null from public.pages where id = t.pg(13)), true,
  'o que ja estava arquivado antes continua arquivado');
select is((select version from public.pages where id = t.pg(10)), 1, 'arquivar e restaurar nao mudam a versao');

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------

select t.login(t.uid('leitor'));
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 7::bigint, 'leitor ve o historico');
select is_empty(format($$ update public.pages set content_md = 'x' where id = %L returning id $$, t.pg(1)), 'leitor nao edita');
select throws_ok($$ insert into public.pages (project_id, created_by) values ('c7000000-0000-4000-a000-000000000001', auth.uid()) $$,
  '42501', null, 'leitor nao cria');
select is_empty($$ delete from public.pages returning id $$, 'leitor nao apaga');

select t.login(t.uid('membro'));
select is_empty(format($$ delete from public.pages where id = %L returning id $$, t.pg(1)), 'membro nao apaga: so arquiva');

select t.login(t.uid('fora'));
select is((select count(*) from public.pages where project_id = 'c7000000-0000-4000-a000-000000000001'), 0::bigint, 'fora nao ve as paginas');
select is((select count(*) from public.page_versions where page_id = t.pg(1)), 0::bigint, 'fora nao ve o historico');
select is_empty(format($$ update public.pages set content_md = 'x' where id = %L returning id $$, t.pg(1)), 'fora nao edita');

-- ---------------------------------------------------------------------------
-- Sem aviso e sem e-mail
-- ---------------------------------------------------------------------------

select t.logout();
select is((select count(*) from public.notifications), 0::bigint, 'pagina nao gera notificacao');
select is((select count(*) from public.email_outbox), 0::bigint, 'pagina nao gera e-mail');

-- ---------------------------------------------------------------------------
-- Privilegios e Realtime
-- ---------------------------------------------------------------------------

select is(
  (select coalesce(array_agg(f order by f), '{}') from unnest(array[
     'app_private.page_versioning()', 'app_private.guard_page_parent()', 'app_private.page_unarchive_orphan()',
     'app_private.page_archive_cascade()', 'app_private.overview_template()', 'app_private.seed_project_overview()']) f
    where has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute')),
  '{}'::text[], 'as funcoes novas ficam fora da API');
select is(has_column_privilege('authenticated', 'public.pages', 'version', 'update'), false, 'versao nao e editavel');
select is(has_column_privilege('authenticated', 'public.pages', 'updated_source', 'update'), false, 'canal nao e editavel pela API');
select isnt_empty($$ select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pages' $$,
  'paginas vao pelo Realtime');

select * from finish();
rollback;
