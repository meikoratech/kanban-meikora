-- Migration 0015: capa do card (cover_path) e mencao na descricao.
begin;
select plan(12);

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
    when 'dono'   then 'a5000000-0000-4000-a000-000000000001'::uuid
    when 'ana'    then 'a5000000-0000-4000-a000-000000000002'::uuid
    when 'bia'    then 'a5000000-0000-4000-a000-000000000003'::uuid
    when 'fora'   then 'a5000000-0000-4000-a000-000000000004'::uuid
  end $$;
create function t.cita(nome text) returns text immutable language sql as $$
  select format('[@%s](mention:%s)', initcap(nome), t.uid(nome)) $$;
create function t.estado() returns uuid stable language sql as $$
  select id from public.states where project_id = 'c5000000-0000-4000-a000-000000000001' order by sort_order limit 1 $$;
grant execute on function t.uid(text), t.cita(text), t.estado() to authenticated;

insert into auth.users (id, email, raw_user_meta_data)
select t.uid(n), n || '@capa.test', jsonb_build_object('full_name', initcap(n))
  from unnest(array['dono','ana','bia','fora']) n;
insert into public.workspaces (id, name, slug) values ('b5000000-0000-4000-a000-000000000001', 'W', 'w-capa');
insert into public.workspace_members (workspace_id, user_id, role)
select 'b5000000-0000-4000-a000-000000000001', t.uid(n), (case n when 'dono' then 'owner' else 'member' end)::public.workspace_role
  from unnest(array['dono','ana','bia','fora']) n;
insert into public.projects (id, workspace_id, name, identifier) values
  ('c5000000-0000-4000-a000-000000000001', 'b5000000-0000-4000-a000-000000000001', 'Capa', 'CAP');
insert into public.project_members (project_id, user_id, role) values
  ('c5000000-0000-4000-a000-000000000001', t.uid('ana'), 'member'),
  ('c5000000-0000-4000-a000-000000000001', t.uid('bia'), 'member');

delete from public.notifications;

-- ---------------------------------------------------------------------------
-- Capa
-- ---------------------------------------------------------------------------

select t.login(t.uid('dono'));
insert into public.tasks (id, project_id, sequence_id, state_id, created_by, title, description_md) values
  ('e5000000-0000-4000-a000-000000000001', 'c5000000-0000-4000-a000-000000000001', 0, t.estado(), t.uid('dono'), 'Com imagem',
   E'Passos:\n\n![tela.png](attachment:e5000000-0000-4000-a000-000000000001/abc.png)\n\n![b](attachment:e5000000-0000-4000-a000-000000000001/def.png)');
select is((select cover_path from public.tasks where id = 'e5000000-0000-4000-a000-000000000001'),
  'e5000000-0000-4000-a000-000000000001/abc.png', 'a capa e a primeira imagem anexada');

update public.tasks set description_md = 'Sem imagem, so [link](https://exemplo.com)'
 where id = 'e5000000-0000-4000-a000-000000000001';
select is((select cover_path from public.tasks where id = 'e5000000-0000-4000-a000-000000000001'),
  null, 'sem imagem anexada, sem capa');

update public.tasks set description_md = '![externa](https://exemplo.com/a.png)'
 where id = 'e5000000-0000-4000-a000-000000000001';
select is((select cover_path from public.tasks where id = 'e5000000-0000-4000-a000-000000000001'),
  null, 'imagem de fora nao vira capa');

select throws_ok($$ update public.tasks set cover_path = 'x' where id = 'e5000000-0000-4000-a000-000000000001' $$,
  null, null, 'ninguem grava a capa direto');

-- ---------------------------------------------------------------------------
-- Mencao na descricao
-- ---------------------------------------------------------------------------

insert into public.tasks (id, project_id, sequence_id, state_id, created_by, title, description_md) values
  ('e5000000-0000-4000-a000-000000000002', 'c5000000-0000-4000-a000-000000000001', 0, t.estado(), t.uid('dono'), 'Mencao',
   'Olha isso ' || t.cita('ana') || ' e ' || t.cita('dono') || ' e ' || t.cita('fora'));
select t.logout();

select results_eq(
  $$ select user_id, actor_id from public.notifications where type = 'mentioned' $$,
  $$ values (t.uid('ana'), t.uid('dono')) $$,
  'criar com mencao avisa so quem tem acesso, e nao quem escreveu');
select is((select payload ->> 'excerpt' from public.notifications where type = 'mentioned'),
  'Olha isso @Ana e @Dono e @Fora', 'o trecho mostra @Nome no lugar do link');
select is((select (payload ->> 'in_description')::boolean from public.notifications where type = 'mentioned'),
  true, 'a notificacao diz que veio da descricao');

select t.login(t.uid('dono'));
update public.tasks set description_md = description_md || ' ' || t.cita('bia')
 where id = 'e5000000-0000-4000-a000-000000000002';
update public.tasks set title = 'Mencao 2' where id = 'e5000000-0000-4000-a000-000000000002';
select t.logout();

select is((select count(*) from public.notifications where type = 'mentioned' and user_id = t.uid('ana')), 1::bigint,
  'editar nao avisa de novo quem ja estava citado');
select is((select count(*) from public.notifications where type = 'mentioned' and user_id = t.uid('bia')), 1::bigint,
  'editar avisa quem entrou agora');

-- E-mail de mencao (ligado por quem quer): chave propria, sem depender de comentario.
insert into public.notification_preferences (user_id, email_mentioned) values (t.uid('ana'), true)
on conflict (user_id) do update set email_mentioned = true;
select t.login(t.uid('dono'));
insert into public.tasks (id, project_id, sequence_id, state_id, created_by, title, description_md) values
  ('e5000000-0000-4000-a000-000000000003', 'c5000000-0000-4000-a000-000000000001', 0, t.estado(), t.uid('dono'), 'E-mail', t.cita('ana')),
  ('e5000000-0000-4000-a000-000000000004', 'c5000000-0000-4000-a000-000000000001', 0, t.estado(), t.uid('dono'), 'E-mail 2', t.cita('ana'));
select t.logout();
select is((select count(*) from public.email_outbox where user_id = t.uid('ana') and template = 'task_mentioned'), 2::bigint,
  'cada mencao na descricao gera o proprio e-mail');
select is((select count(*) from public.email_outbox where user_id = t.uid('ana') and template = 'task_mentioned'
             and (payload ->> 'in_description')::boolean), 2::bigint, 'o e-mail sabe que veio da descricao');

select is(has_function_privilege('authenticated', 'app_private.notify_description_mention()', 'execute'), false,
  'o trigger de mencao fica fora da API');

select * from finish();
rollback;
