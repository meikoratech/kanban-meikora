-- Logo do projeto (migration 0012): bucket, policies do Storage e a coluna logo_path.
begin;
select plan(17);

create schema t;
grant usage on schema t to authenticated;

create function t.login(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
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
    when 'dono'   then 'a3000000-0000-4000-a000-000000000001'::uuid
    when 'admin'  then 'a3000000-0000-4000-a000-000000000002'::uuid
    when 'membro' then 'a3000000-0000-4000-a000-000000000003'::uuid
    when 'leitor' then 'a3000000-0000-4000-a000-000000000004'::uuid
    when 'fora'   then 'a3000000-0000-4000-a000-000000000005'::uuid
  end $$;
grant execute on function t.uid(text) to authenticated;

insert into auth.users (id, email)
select t.uid(n), n || '@logos.test' from unnest(array['dono','admin','membro','leitor','fora']) n;
insert into public.workspaces (id, name, slug) values ('b3000000-0000-4000-a000-000000000001', 'W', 'w-logos');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b3000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b3000000-0000-4000-a000-000000000001', t.uid('admin'), 'member'),
  ('b3000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b3000000-0000-4000-a000-000000000001', t.uid('leitor'), 'member'),
  ('b3000000-0000-4000-a000-000000000001', t.uid('fora'), 'member');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c3000000-0000-4000-a000-000000000001', 'b3000000-0000-4000-a000-000000000001', 'Site', 'LOGO'),
  ('c3000000-0000-4000-a000-000000000002', 'b3000000-0000-4000-a000-000000000001', 'Outro', 'LOGB');
insert into public.project_members (project_id, user_id, role) values
  ('c3000000-0000-4000-a000-000000000001', t.uid('admin'), 'admin'),
  ('c3000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c3000000-0000-4000-a000-000000000001', t.uid('leitor'), 'viewer');

-- ---------------------------------------------------------------------------
-- Bucket e coluna
-- ---------------------------------------------------------------------------

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'project-logos' $$,
  $$ values (true, 524288::bigint, array['image/png', 'image/jpeg', 'image/webp']) $$,
  'bucket de logos e publico, com 512 KB e so imagens raster');
select is((select logo_path from public.projects where id = 'c3000000-0000-4000-a000-000000000001'), null,
  'projeto nasce sem logo');
select ok(has_column_privilege('authenticated', 'public.projects', 'logo_path', 'update'), 'logo e editavel pela API');
select ok(not has_function_privilege('authenticated', 'app_private.project_logo_check()', 'execute')
      and not has_function_privilege('anon', 'app_private.logo_project(text)', 'execute'),
  'funcoes novas fora da API, salvo a da policy');

-- ---------------------------------------------------------------------------
-- Envio do arquivo: so quem administra o projeto, na pasta do projeto
-- ---------------------------------------------------------------------------

select t.login(t.uid('admin'));
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values
  ('project-logos', 'c3000000-0000-4000-a000-000000000001/um.png', '{"size": 10, "mimetype": "image/png"}') $$,
  'admin do projeto envia a logo');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('project-logos', 'qualquer/coisa.png') $$,
  '42501', null, 'caminho fora do formato e recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('project-logos', 'c3000000-0000-4000-a000-000000000002/x.png') $$,
  '42501', null, 'admin de um projeto nao envia para outro');

select t.login(t.uid('membro'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('project-logos', 'c3000000-0000-4000-a000-000000000001/dois.png') $$,
  '42501', null, 'membro nao envia logo');

select t.login(t.uid('fora'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('project-logos', 'c3000000-0000-4000-a000-000000000001/tres.png') $$,
  '42501', null, 'fora do projeto nao envia logo');

select t.login(t.uid('dono'));
select lives_ok($$ insert into storage.objects (bucket_id, name) values
  ('project-logos', 'c3000000-0000-4000-a000-000000000002/outro.png') $$,
  'dono do workspace envia para qualquer projeto');

-- ---------------------------------------------------------------------------
-- A coluna so aponta para um arquivo enviado, na pasta do proprio projeto
-- ---------------------------------------------------------------------------

select t.login(t.uid('admin'));
select throws_ok($$ update public.projects set logo_path = 'c3000000-0000-4000-a000-000000000001/nunca.png'
                     where id = 'c3000000-0000-4000-a000-000000000001' $$,
  '23514', 'A logo não foi enviada', 'logo sem arquivo enviado e recusada');
select throws_ok($$ update public.projects set logo_path = 'c3000000-0000-4000-a000-000000000002/outro.png'
                     where id = 'c3000000-0000-4000-a000-000000000001' $$,
  '23514', null, 'arquivo de outro projeto e recusado');
select lives_ok($$ update public.projects set logo_path = 'c3000000-0000-4000-a000-000000000001/um.png'
                    where id = 'c3000000-0000-4000-a000-000000000001' $$,
  'admin define a logo enviada');
select lives_ok($$ update public.projects set name = 'Site novo' where id = 'c3000000-0000-4000-a000-000000000001' $$,
  'editar outro campo nao exige reenviar a logo');

select t.login(t.uid('membro'));
update public.projects set logo_path = null where id = 'c3000000-0000-4000-a000-000000000001';
select t.logout();
select is((select logo_path from public.projects where id = 'c3000000-0000-4000-a000-000000000001'),
  'c3000000-0000-4000-a000-000000000001/um.png', 'membro nao troca a logo');

-- ---------------------------------------------------------------------------
-- Leitura. A remocao segue a mesma regra do envio (policy logos_objects_delete);
-- o Storage nao deixa apagar por SQL direto, entao so conferimos a policy.
-- ---------------------------------------------------------------------------

select t.login(t.uid('leitor'));
select is((select count(*) from storage.objects where bucket_id = 'project-logos'), 1::bigint,
  'leitor ve so a logo do projeto dele');
select t.logout();
select is(
  (select array_agg(policyname::text order by policyname) from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'logos_%'),
  array['logos_mfa_required', 'logos_objects_delete', 'logos_objects_insert', 'logos_objects_select'],
  'policies de logo no Storage, com a exigencia de MFA');

select * from finish();
rollback;
