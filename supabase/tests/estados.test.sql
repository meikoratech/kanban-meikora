-- Estados padrao do projeto, com a etapa "Completo" (migration 0013).
begin;
select plan(6);

insert into public.workspaces (id, name, slug) values ('b7000000-0000-4000-a000-000000000001', 'E', 'e-estados');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c7000000-0000-4000-a000-000000000001', 'b7000000-0000-4000-a000-000000000001', 'Estados', 'EST');

select is(
  (select array_agg(name order by sort_order) from public.states
    where project_id = 'c7000000-0000-4000-a000-000000000001'),
  array['Backlog', 'A fazer', 'Em andamento', 'Em revisão', 'Completo', 'Concluída', 'Cancelada'],
  'projeto novo nasce com os 7 estados, Completo entre Em revisão e Concluída');

select is(
  (select "group"::text from public.states
    where project_id = 'c7000000-0000-4000-a000-000000000001' and name = 'Completo'),
  'started', 'Completo e do grupo started (coluna aberta no board)');

select is(
  (select name from public.states
    where project_id = 'c7000000-0000-4000-a000-000000000001' and is_default),
  'A fazer', 'o estado padrao continua A fazer');

select is(
  (select count(*) from public.states
    where project_id = 'c7000000-0000-4000-a000-000000000001' and "group" = 'completed'),
  1::bigint, 'Concluída segue como o unico estado completed');

select is(app_private.email_stage('started', 'started'), null,
  'Em revisão -> Completo nao manda e-mail de etapa');
select is(app_private.email_stage('completed', 'started'), 'completed',
  'Completo -> Concluída manda o e-mail de conclusao');

select * from finish();
rollback;
