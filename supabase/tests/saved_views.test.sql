-- Visoes salvas da fase 3. A tabela vem da migration 0003, as policies da 0004.
begin;
select plan(17);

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

insert into auth.users (id, email)
select t.uid(n), n || '@views.test' from unnest(array['dono','membro','leitor','fora']) n;

insert into public.workspaces (id, name, slug) values ('b0000000-0000-4000-a000-000000000001', 'W', 'w-views');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b0000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b0000000-0000-4000-a000-000000000001', t.uid('fora'), 'member');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c0000000-0000-4000-a000-000000000001', 'b0000000-0000-4000-a000-000000000001', 'Site', 'VWS'),
  ('c0000000-0000-4000-a000-000000000002', 'b0000000-0000-4000-a000-000000000001', 'Outro', 'OUT');
insert into public.project_members (project_id, user_id, role) values
  ('c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');

-- Criacao com RETURNING, como o servico faz.
select t.login(t.uid('membro'));
select lives_ok($$ insert into public.saved_views (id, project_id, owner_id, name, is_shared, filters) values
  ('d0000000-0000-4000-a000-000000000001', 'c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'Compartilhada', true, '{"q":"x"}')
  returning id $$, 'insert com returning funciona');
select lives_ok($$ insert into public.saved_views (id, project_id, owner_id, name) values
  ('d0000000-0000-4000-a000-000000000002', 'c0000000-0000-4000-a000-000000000001', t.uid('membro'), 'Pessoal') $$, 'visao pessoal');
select throws_ok(format($$ insert into public.saved_views (project_id, owner_id, name) values ('c0000000-0000-4000-a000-000000000001', %L, 'x') $$, t.uid('leitor')),
  '42501', null, 'nao cria visao em nome de outra pessoa');
select throws_ok($$ insert into public.saved_views (project_id, owner_id, name) values ('c0000000-0000-4000-a000-000000000002', t.uid('membro'), 'x') $$,
  '42501', null, 'nao cria visao em projeto sem acesso');
select lives_ok($$ insert into public.saved_views (id, owner_id, name, is_shared) values
  ('d0000000-0000-4000-a000-000000000003', t.uid('membro'), 'Sem projeto', true) $$, 'sem projeto: aceita');
select is((select count(*) from public.saved_views), 3::bigint, 'dona ve as proprias');

-- Leitura
select t.logout();
select t.login(t.uid('leitor'));
select is((select array_agg(name) from public.saved_views), array['Compartilhada'], 'leitor do projeto ve so a compartilhada');
select lives_ok($$ insert into public.saved_views (project_id, owner_id, name, is_shared) values ('c0000000-0000-4000-a000-000000000001', t.uid('leitor'), 'Do leitor', true) $$, 'leitor tambem salva visao');

select t.logout();
select t.login(t.uid('fora'));
select is((select count(*) from public.saved_views), 0::bigint, 'fora do projeto: nao ve, nem a sem projeto compartilhada');

select t.logout();
select t.login(t.uid('dono'));
select is((select count(*) from public.saved_views where is_shared and project_id is not null), 2::bigint, 'dono do workspace ve as compartilhadas');
select is((select count(*) from public.saved_views where not is_shared), 0::bigint, 'nem o dono do workspace ve as pessoais');

-- Escrita de quem nao e dono da visao volta zero linhas, sem erro.
select t.logout();
select t.login(t.uid('leitor'));
select is_empty($$ update public.saved_views set name = 'x' where id = 'd0000000-0000-4000-a000-000000000001' returning id $$, 'outra pessoa nao edita');
select is_empty($$ delete from public.saved_views where id = 'd0000000-0000-4000-a000-000000000001' returning id $$, 'outra pessoa nao apaga');
select throws_ok($$ update public.saved_views set owner_id = t.uid('leitor') where id = 'd0000000-0000-4000-a000-000000000001' $$, '42501', null, 'coluna owner_id nao tem grant');

select t.logout();
select t.login(t.uid('membro'));
select results_eq($$ update public.saved_views set is_shared = false where id = 'd0000000-0000-4000-a000-000000000001' returning is_shared $$, array[false], 'dona deixa de compartilhar');
select throws_ok($$ update public.saved_views set project_id = 'c0000000-0000-4000-a000-000000000002' where id = 'd0000000-0000-4000-a000-000000000001' $$, '42501', null, 'nao leva a visao para projeto sem acesso');
select results_eq($$ delete from public.saved_views where id = 'd0000000-0000-4000-a000-000000000002' returning name $$, array['Pessoal'], 'dona apaga');

select * from finish();
rollback;
