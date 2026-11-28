-- Fase 8: eventos de entregabilidade do MillionSend e indices (migration 0010).
begin;
select plan(18);

create schema t;
grant usage on schema t to authenticated, service_role;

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
    when 'dono'   then 'a8000000-0000-4000-a000-000000000001'::uuid
    when 'membro' then 'a8000000-0000-4000-a000-000000000002'::uuid
    when 'ana'    then 'a8000000-0000-4000-a000-000000000003'::uuid
    when 'sem'    then 'a8000000-0000-4000-a000-000000000004'::uuid
  end $$;
grant execute on function t.uid(text) to authenticated, service_role;

insert into auth.users (id, email)
select t.uid(n), n || '@entrega.test' from unnest(array['dono','membro','ana','sem']) n;
insert into public.workspaces (id, name, slug) values ('b8000000-0000-4000-a000-000000000001', 'W', 'w-entrega');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b8000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b8000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b8000000-0000-4000-a000-000000000001', t.uid('ana'), 'member');

-- Isola do que ja existir no banco local. O rollback devolve.
delete from public.email_events;
delete from public.email_outbox;
delete from vault.secrets where name in ('email_worker_url', 'email_webhook_secret');

insert into public.email_outbox (id, user_id, to_email, template, payload, dedupe_key, status, provider_id) values
  ('d8000000-0000-4000-a000-000000000001', t.uid('membro'), 'membro@entrega.test', 'task_assigned', '{}', 'k1', 'pending', null),
  ('d8000000-0000-4000-a000-000000000002', t.uid('ana'), 'ana@entrega.test', 'task_assigned', '{}', 'k2', 'pending', null);
-- O trigger da fila so aceita `provider_id` junto com o envio.
update public.email_outbox set status = 'sending' where id::text like 'd8%';
update public.email_outbox set status = 'sent', provider_id = 'prov-membro' where id = 'd8000000-0000-4000-a000-000000000001';
update public.email_outbox set status = 'sent', provider_id = 'prov-ana' where id = 'd8000000-0000-4000-a000-000000000002';

-- ---------------------------------------------------------------------------
-- Gravacao pela service role
-- ---------------------------------------------------------------------------

set local role service_role;
insert into public.email_events (webhook_id, type, provider_id, to_email, detail, occurred_at, outbox_id) values
  ('msg_1', 'email.bounced', 'prov-membro', 'Membro@Entrega.test', 'Permanent', now(), 'd8000000-0000-4000-a000-000000000002'),
  ('msg_2', 'email.complained', 'prov-ana', 'ana@entrega.test', null, now(), null),
  ('msg_3', 'email.bounced', 'prov-convite', 'novo@entrega.test', 'Permanent', now(), null);
reset role;

select is((select outbox_id from public.email_events where webhook_id = 'msg_1'),
  'd8000000-0000-4000-a000-000000000001'::uuid, 'o trigger liga o evento ao e-mail pelo provider_id, e ignora o outbox_id enviado');
select is((select to_email from public.email_events where webhook_id = 'msg_1'),
  'membro@entrega.test', 'o destinatario fica em minusculas');
select is((select outbox_id from public.email_events where webhook_id = 'msg_3'), null,
  'e-mail do Auth (sem linha na fila) fica sem outbox_id');

set local role service_role;
select throws_ok(
  $$insert into public.email_events (webhook_id, type, to_email, occurred_at) values ('msg_1', 'email.bounced', 'x@y', now())$$,
  '23505', null, 'a mesma entrega do webhook nao entra duas vezes');
select throws_ok(
  $$insert into public.email_events (webhook_id, type, to_email, occurred_at) values ('msg_9', 'email.opened', 'x@y', now())$$,
  '23514', null, 'so os tipos de entregabilidade entram');
reset role;

-- ---------------------------------------------------------------------------
-- Leitura: a pessoa ve os proprios, dono ve todos, ninguem escreve
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
select is((select count(*) from public.email_events), 1::bigint, 'o membro ve so o evento do proprio e-mail');
select is((select webhook_id from public.email_events), 'msg_1', 'e e o bounce dele');
select throws_ok(
  $$insert into public.email_events (webhook_id, type, to_email, occurred_at) values ('msg_x', 'email.bounced', 'x@y', now())$$,
  '42501', null, 'authenticated nao grava eventos');
select throws_ok($$update public.email_events set detail = 'mexido'$$, '42501', null, 'authenticated nao altera eventos');
select throws_ok($$delete from public.email_events$$, '42501', null, 'authenticated nao apaga eventos');
select t.logout();

select t.login(t.uid('ana'));
select is((select array_agg(webhook_id) from public.email_events), array['msg_2'], 'ana ve so a reclamacao dela');
select t.logout();

select t.login(t.uid('dono'));
select is((select count(*) from public.email_events), 3::bigint, 'o dono ve os da equipe e os do Auth');
select t.logout();

select t.login(t.uid('sem'));
select is((select count(*) from public.email_events), 0::bigint, 'quem nao tem workspace nao ve nada');
select t.logout();

set local role anon;
select throws_ok($$select * from public.email_events$$, '42501', null, 'anon nao le eventos');
reset role;

-- ---------------------------------------------------------------------------
-- Privilegios das funcoes e indices
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('authenticated', 'app_private.email_event_link()', 'execute'),
  'o trigger nao e executavel pela API');
select ok(not has_function_privilege('anon', 'app_private.can_read_email_event(uuid)', 'execute'),
  'anon nao executa a funcao da policy');
select ok(has_function_privilege('authenticated', 'app_private.can_read_email_event(uuid)', 'execute'),
  'authenticated executa a funcao da policy');
select is(
  (select count(*)::int from pg_indexes where schemaname = 'public' and indexname in (
    'invitations_invited_by_idx', 'projects_created_by_idx', 'projects_lead_id_idx', 'saved_views_owner_id_idx',
    'saved_views_project_id_idx', 'task_activity_actor_id_idx', 'task_assignees_assigned_by_idx',
    'task_attachments_uploaded_by_idx', 'task_comments_author_id_idx', 'tasks_created_by_idx', 'tasks_state_id_idx')),
  11, 'as chaves estrangeiras apontadas pelo advisor tem indice');

select * from finish();
rollback;
