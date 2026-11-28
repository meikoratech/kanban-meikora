-- Fase 8: MFA TOTP opcional. Com fator verificado, so a sessao aal2 (ou o token do OAuth) le e escreve.
begin;
select plan(16);

create schema t;
grant usage on schema t to authenticated;

create function t.login(u uuid, aal text, client text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('sub', u, 'role', 'authenticated', 'aal', aal, 'client_id', client))::text, true);
  execute 'set local role authenticated';
end $$;
create function t.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
create function t.estado() returns uuid stable security definer language sql as $$
  select id from public.states where project_id = 'c9000000-0000-4000-a000-000000000001' order by sort_order limit 1 $$;
grant execute on all functions in schema t to authenticated;

insert into auth.users (id, email) values
  ('a9000000-0000-4000-a000-000000000001', 'comfator@mfa.test'),
  ('a9000000-0000-4000-a000-000000000002', 'semfator@mfa.test'),
  ('a9000000-0000-4000-a000-000000000003', 'pendente@mfa.test');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  (gen_random_uuid(), 'a9000000-0000-4000-a000-000000000001', 'celular', 'totp', 'verified', now(), now()),
  (gen_random_uuid(), 'a9000000-0000-4000-a000-000000000003', 'celular', 'totp', 'unverified', now(), now());
insert into public.workspaces (id, name, slug) values ('b9000000-0000-4000-a000-000000000001', 'W', 'w-mfa');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b9000000-0000-4000-a000-000000000001', 'a9000000-0000-4000-a000-000000000001', 'owner'),
  ('b9000000-0000-4000-a000-000000000001', 'a9000000-0000-4000-a000-000000000002', 'admin'),
  ('b9000000-0000-4000-a000-000000000001', 'a9000000-0000-4000-a000-000000000003', 'admin');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c9000000-0000-4000-a000-000000000001', 'b9000000-0000-4000-a000-000000000001', 'Site', 'MFA');

select is(
  (select count(*)::int from pg_tables t
    where t.schemaname = 'public'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename
                        and p.policyname = 'mfa_required' and p.permissive = 'RESTRICTIVE')),
  0, 'toda tabela do public tem a policy restritiva de MFA');

select t.login('a9000000-0000-4000-a000-000000000001', 'aal1');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 0,
  'com fator verificado, a sessao aal1 nao ve projetos');
select is((select count(*)::int from public.workspace_members where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 0,
  'nem o proprio workspace');
select throws_ok(
  $$insert into public.tasks (project_id, title, state_id) values ('c9000000-0000-4000-a000-000000000001', 'x', t.estado())$$,
  '42501', null, 'e nao cria task');
select is((select count(*)::int from public.profiles where id = 'a9000000-0000-4000-a000-000000000001'), 0,
  'nem le o proprio perfil');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000001', 'aal2');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 1,
  'depois do codigo (aal2), ve o projeto');
select lives_ok(
  $$insert into public.tasks (project_id, title, state_id) values ('c9000000-0000-4000-a000-000000000001', 'com aal2', t.estado())$$,
  'e cria task');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000001', 'aal1', 'cliente-mcp');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 0,
  'token do OAuth aprovado so com a senha (aal1) nao ve nada');
select throws_ok($$insert into public.oauth_mfa_clients (client_id) values ('cliente-mcp')$$, '42501', null,
  'e nao consegue se liberar sozinho');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000001', 'aal2');
select lives_ok($$insert into public.oauth_mfa_clients (client_id) values ('cliente-mcp')$$,
  'a tela de consentimento (aal2) libera o cliente');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000001', 'aal1', 'cliente-mcp');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 1,
  'token do OAuth do cliente aprovado com aal2 funciona');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000001', 'aal1', 'outro-cliente');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 0,
  'outro cliente continua bloqueado');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000002', 'aal1');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 1,
  'sem fator, aal1 basta');
select t.logout();

select t.login('a9000000-0000-4000-a000-000000000003', 'aal1');
select is((select count(*)::int from public.projects where workspace_id = 'b9000000-0000-4000-a000-000000000001'), 1,
  'fator ainda nao verificado nao conta');
select t.logout();

select ok(not has_function_privilege('anon', 'app_private.mfa_satisfied()', 'execute'), 'anon nao executa mfa_satisfied');
select ok(exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                    and policyname = 'attachments_mfa_required' and permissive = 'RESTRICTIVE'),
  'anexos tambem exigem o segundo fator');

select * from finish();
rollback;
