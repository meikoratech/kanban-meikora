-- Fase 6: fila de e-mail, chamada ao Worker pelo Vault, lembretes e log (migration 0008).
begin;
select plan(79);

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
    when 'dono'   then 'a6000000-0000-4000-a000-000000000001'::uuid
    when 'membro' then 'a6000000-0000-4000-a000-000000000002'::uuid
    when 'ana'    then 'a6000000-0000-4000-a000-000000000003'::uuid
    when 'fora'   then 'a6000000-0000-4000-a000-000000000004'::uuid
    when 'admin'  then 'a6000000-0000-4000-a000-000000000005'::uuid
  end $$;
create function t.task(n int) returns uuid immutable language sql as $$
  select ('e6000000-0000-4000-a000-00000000000' || n)::uuid $$;
create function t.estado(nome text) returns uuid stable language sql as $$
  select id from public.states
   where project_id = 'c6000000-0000-4000-a000-000000000001' and states.name = estado.nome $$;
grant execute on function t.uid(text), t.task(int), t.estado(text) to authenticated, service_role;

-- Linhas da fila e chamadas ao Worker, vistas sem RLS.
create function t.fila(quem text, modelo text) returns bigint stable language sql as $$
  select count(*) from public.email_outbox where user_id = t.uid(quem) and template = modelo $$;
create function t.chamadas() returns bigint stable language sql as $$
  select count(*) from net.http_request_queue where url = 'https://worker.test/api/internal/send-email' $$;
create function t.nova_transacao() returns void language sql as $$
  select set_config('app.email_worker_kicked', '', true) $$;

insert into auth.users (id, email, raw_user_meta_data)
select t.uid(n), n || '@emails.test', jsonb_build_object('full_name', initcap(n))
  from unnest(array['dono','membro','ana','fora','admin']) n;
insert into public.workspaces (id, name, slug) values ('b6000000-0000-4000-a000-000000000001', 'W', 'w-emails');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('b6000000-0000-4000-a000-000000000001', t.uid('dono'), 'owner'),
  ('b6000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('b6000000-0000-4000-a000-000000000001', t.uid('ana'), 'member'),
  ('b6000000-0000-4000-a000-000000000001', t.uid('fora'), 'member'),
  ('b6000000-0000-4000-a000-000000000001', t.uid('admin'), 'admin');
insert into public.projects (id, workspace_id, name, identifier) values
  ('c6000000-0000-4000-a000-000000000001', 'b6000000-0000-4000-a000-000000000001', 'Site', 'EML');
insert into public.project_members (project_id, user_id, role) values
  ('c6000000-0000-4000-a000-000000000001', t.uid('membro'), 'member'),
  ('c6000000-0000-4000-a000-000000000001', t.uid('ana'), 'member');
insert into public.tasks (id, project_id, sequence_id, title, description_md, state_id, priority, created_by)
select t.task(n), 'c6000000-0000-4000-a000-000000000001', 0, 'Task ' || n,
       case n when 1 then E'# Contexto\n\nRevisar o **layout** com [@Ana](mention:a6000000-0000-4000-a000-000000000003).' else '' end,
       t.estado('A fazer'), 'high', t.uid('dono')
  from generate_series(1, 9) n;

-- Isola do que ja existir no banco local, e usa um Worker de teste. O rollback devolve.
delete from public.notifications;
delete from public.email_outbox;
delete from vault.secrets where name in ('email_worker_url', 'email_webhook_secret');

-- ---------------------------------------------------------------------------
-- Sem Vault configurado, nada e chamado
-- ---------------------------------------------------------------------------

select t.login(t.uid('dono'));
insert into public.task_assignees (task_id, user_id) values (t.task(1), t.uid('membro'));
select t.logout();

select is(t.fila('membro', 'task_assigned'), 1::bigint, 'atribuir enfileira o e-mail de quem recebeu');
select is(t.chamadas(), 0::bigint, 'sem URL e segredo no Vault, o Worker nao e chamado');
select is((select payload ->> 'identifier' from public.email_outbox where user_id = t.uid('membro')),
  'EML-1', 'o e-mail leva o identificador da task');
select is((select payload ->> 'actor' from public.email_outbox where user_id = t.uid('membro')),
  'Dono', 'e o nome de quem atribuiu');
select is((select payload ->> 'excerpt' from public.email_outbox where user_id = t.uid('membro')),
  'Contexto Revisar o layout com @Ana.', 'o trecho da descricao vem sem Markdown e com a mencao legivel');
select is((select to_email from public.email_outbox where user_id = t.uid('membro')),
  'membro@emails.test', 'o destino e o e-mail do perfil');

-- ---------------------------------------------------------------------------
-- Vault: o banco chama o Worker com o segredo, uma vez por transacao
-- ---------------------------------------------------------------------------

select vault.create_secret('https://worker.test/api/internal/send-email', 'email_worker_url');
select vault.create_secret('segredo-de-teste', 'email_webhook_secret');
select t.nova_transacao();

select t.login(t.uid('dono'));
insert into public.task_assignees (task_id, user_id) values (t.task(2), t.uid('membro')), (t.task(2), t.uid('ana'));
insert into public.task_assignees (task_id, user_id) values (t.task(3), t.uid('membro'));
select t.logout();

select is(t.chamadas(), 1::bigint, 'tres e-mails na mesma transacao chamam o Worker uma vez');
select is((select headers ->> 'x-webhook-secret' from net.http_request_queue
            where url = 'https://worker.test/api/internal/send-email'),
  'segredo-de-teste', 'a chamada leva o segredo do Vault no cabecalho');
select is((select method from net.http_request_queue where url = 'https://worker.test/api/internal/send-email'),
  'POST', 'a chamada e um POST');

select t.nova_transacao();
insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
values (t.uid('membro'), 'membro@emails.test', 'task_assigned', '{}', 'assigned:teste')
on conflict (dedupe_key) do nothing;
insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
values (t.uid('membro'), 'membro@emails.test', 'task_assigned', '{}', 'assigned:teste')
on conflict (dedupe_key) do nothing;
select is((select count(*) from public.email_outbox where dedupe_key = 'assigned:teste'), 1::bigint,
  'a chave de deduplicacao segura o segundo e-mail');
select is(t.chamadas(), 2::bigint, 'nova transacao chama de novo');

select t.nova_transacao();
insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
values (t.uid('membro'), 'membro@emails.test', 'task_assigned', '{}', 'assigned:teste')
on conflict (dedupe_key) do nothing;
select is(t.chamadas(), 2::bigint, 'insert que nao grava nada nao chama o Worker');

select throws_ok($$ insert into public.email_outbox (to_email, template, payload, dedupe_key)
                    values ('x@emails.test', 'spam', '{}', 'x') $$, '23514', null, 'template desconhecido e recusado');
select throws_ok($$ insert into public.email_outbox (to_email, template, payload)
                    values ('x@emails.test', 'task_assigned', '{}') $$, '23502', null, 'sem chave de deduplicacao e recusado');
delete from public.email_outbox where dedupe_key = 'assigned:teste';

-- ---------------------------------------------------------------------------
-- Quem recebe: ninguem recebe da propria acao, e a preferencia manda
-- ---------------------------------------------------------------------------

select t.login(t.uid('dono'));
insert into public.task_assignees (task_id, user_id) values (t.task(4), t.uid('dono'));
select t.logout();
select is(t.fila('dono', 'task_assigned'), 0::bigint, 'quem se atribui nao recebe e-mail');

update public.notification_preferences set email_assigned = false where user_id = t.uid('ana');
select t.login(t.uid('dono'));
insert into public.task_assignees (task_id, user_id) values (t.task(4), t.uid('ana'));
select t.logout();
select is(t.fila('ana', 'task_assigned'), 1::bigint, 'com a preferencia desligada, nao sai e-mail novo (so o da task 2)');
select is((select count(*) from public.notifications where user_id = t.uid('ana') and task_id = t.task(4)), 1::bigint,
  'mas o sino recebe a notificacao');
update public.notification_preferences set email_assigned = true where user_id = t.uid('ana');

-- Comentario e mencao: desligados por padrao (o sino recebe).
select t.login(t.uid('dono'));
insert into public.task_comments (id, task_id, body_md)
values ('f6000000-0000-4000-a000-000000000001', t.task(2), 'Primeiro, [@Ana](mention:a6000000-0000-4000-a000-000000000003).');
select t.logout();
select is(t.fila('membro', 'task_commented') + t.fila('ana', 'task_mentioned'), 0::bigint,
  'comentario e mencao nao enviam e-mail por padrao');
select is((select count(*) from public.notifications where task_id = t.task(2) and type in ('commented', 'mentioned')), 2::bigint,
  'mas o sino recebe os dois');

-- Ligados: membro e ana sao responsaveis da task 2. O dono cita a ana.
update public.notification_preferences set email_commented = true where user_id = t.uid('membro');
update public.notification_preferences set email_mentioned = true, email_commented = true where user_id = t.uid('ana');
select t.login(t.uid('dono'));
insert into public.task_comments (id, task_id, body_md)
values ('f6000000-0000-4000-a000-000000000002', t.task(2), 'Pode revisar, [@Ana](mention:a6000000-0000-4000-a000-000000000003)?');
select t.logout();

select is(t.fila('membro', 'task_commented'), 1::bigint, 'com a preferencia ligada, o responsavel recebe o e-mail do comentario');
select is(t.fila('ana', 'task_mentioned'), 1::bigint, 'e quem foi citado recebe o da mencao');
select is(t.fila('ana', 'task_commented'), 0::bigint, 'sem receber tambem o do comentario');
select is(t.fila('dono', 'task_commented') + t.fila('dono', 'task_mentioned'), 0::bigint, 'o autor nao recebe nada');
select is((select payload ->> 'excerpt' from public.email_outbox where user_id = t.uid('ana') and template = 'task_mentioned'),
  'Pode revisar, @Ana?', 'o trecho e o do comentario, com a mencao legivel');
select is((select dedupe_key from public.email_outbox where user_id = t.uid('ana') and template = 'task_mentioned'),
  'mention:f6000000-0000-4000-a000-000000000002:' || t.uid('ana'), 'a chave da mencao e comentario e pessoa');

select t.login(t.uid('dono'));
update public.task_comments set body_md = body_md || ' Obrigado.' where id = 'f6000000-0000-4000-a000-000000000002';
select t.logout();
select is(t.fila('ana', 'task_mentioned'), 1::bigint, 'editar o comentario nao repete o e-mail');

-- Etapas (em ordem alfabetica: o now() nao muda dentro do teste): so em andamento, concluida e a volta de em andamento para pendente.
-- A task 2 foi criada pelo dono e tem membro e ana como responsaveis; quem move e o admin.
create function t.etapas(quem text) returns text stable language sql as $$
  select coalesce(string_agg(payload ->> 'stage', ',' order by payload ->> 'stage'), '')
    from public.email_outbox where user_id = t.uid(quem) and template = 'task_state_changed' $$;

select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('Em andamento') where id = t.task(2);
select t.logout();
select is(t.etapas('membro'), 'started', 'ir para em andamento envia e-mail ao responsavel');
select is(t.etapas('dono'), 'started', 'e a quem criou a task');

select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('Em revisão') where id = t.task(2);
select t.logout();
select is(t.etapas('membro'), 'started', 'mudar entre etapas em andamento nao envia');
select is((select count(*) from public.notifications where user_id = t.uid('membro') and type = 'state_changed'), 2::bigint,
  'mas o sino recebe cada mudanca');

select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('A fazer') where id = t.task(2);
select t.logout();
select is(t.etapas('membro'), 'reopened,started', 'voltar de em andamento para pendente envia');

select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('Backlog') where id = t.task(2);
select t.logout();
select is(t.etapas('membro'), 'reopened,started', 'mover entre etapas pendentes nao envia');

select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('Concluída') where id = t.task(2);
select t.logout();
select is(t.etapas('membro'), 'completed,reopened,started', 'concluir envia');
select is((select payload ->> 'new_state' from public.email_outbox
            where user_id = t.uid('membro') and payload ->> 'stage' = 'completed'),
  'Concluída', 'com o nome do estado novo');
select is(t.etapas('admin'), '', 'quem moveu nao recebe nada');

update public.notification_preferences set email_state_changed = false where user_id = t.uid('membro');
select t.login(t.uid('admin'));
update public.tasks set state_id = t.estado('Em andamento') where id = t.task(3);
select t.logout();
select is(t.etapas('membro'), 'completed,reopened,started', 'com a preferencia desligada, nao envia');
update public.notification_preferences set email_state_changed = true where user_id = t.uid('membro');

select t.login(t.uid('membro'));
update public.tasks set state_id = t.estado('A fazer') where id = t.task(3);
select t.logout();
select is(t.etapas('membro'), 'completed,reopened,started', 'quem muda o estado nao recebe o proprio e-mail');
select is((select count(*) from public.email_outbox where user_id = t.uid('dono') and payload ->> 'task_id' = t.task(3)::text
             and payload ->> 'stage' = 'reopened'), 1::bigint, 'mas quem criou a task recebe');

-- ---------------------------------------------------------------------------
-- Transicoes da fila (o Worker usa a service role)
-- ---------------------------------------------------------------------------

create temporary table alvo as
  select id from public.email_outbox where user_id = t.uid('membro') and template = 'task_assigned'
   order by created_at limit 1;
grant select on alvo to service_role;
set local role service_role;

update public.email_outbox set status = 'sending' where id = (select id from alvo);
select is((select attempts from public.email_outbox where id = (select id from alvo)), 1, 'reservar conta a tentativa');
select is((select next_attempt_at from public.email_outbox where id = (select id from alvo)), now() + interval '10 minutes',
  'e segura a linha por 10 minutos');

update public.email_outbox set status = 'failed', last_error = repeat('x', 900) where id = (select id from alvo);
select is((select next_attempt_at from public.email_outbox where id = (select id from alvo)), now() + interval '2 minutes',
  'falha na 1a tentativa volta em 2 minutos');
select is((select char_length(last_error) from public.email_outbox where id = (select id from alvo)), 500,
  'o erro e cortado em 500 caracteres');
select throws_ok($$ update public.email_outbox set status = 'sent' where id = (select id from alvo) $$,
  '23514', null, 'so marca enviado o que esta reservado');

update public.email_outbox set status = 'sending' where id = (select id from alvo);
update public.email_outbox set status = 'failed', last_error = 'de novo' where id = (select id from alvo);
select is((select next_attempt_at from public.email_outbox where id = (select id from alvo)), now() + interval '4 minutes',
  'falha na 2a tentativa volta em 4 minutos');

update public.email_outbox set status = 'sending', payload = '{"forjado": true}', to_email = 'outro@emails.test'
 where id = (select id from alvo);
select is((select to_email from public.email_outbox where id = (select id from alvo)), 'membro@emails.test',
  'o destino nao muda');
select is((select payload ->> 'forjado' from public.email_outbox where id = (select id from alvo)), null,
  'o conteudo nao muda');

update public.email_outbox set status = 'sent', provider_id = 'prov-1' where id = (select id from alvo);
select is((select status::text || ':' || provider_id || ':' || (sent_at = now())::text from public.email_outbox where id = (select id from alvo)),
  'sent:prov-1:true', 'enviado guarda o id do provedor e a hora');
select is((select last_error from public.email_outbox where id = (select id from alvo)), null, 'e limpa o erro');
select throws_ok($$ update public.email_outbox set status = 'sending' where id = (select id from alvo) $$,
  '23514', null, 'o que ja saiu nao volta para a fila');

-- Esgotar: 5 tentativas e acabou.
create temporary table outro as
  select id from public.email_outbox where user_id = t.uid('membro') and template = 'task_commented';
grant select on outro to service_role;
update public.email_outbox set status = 'sending' where id = (select id from outro);
update public.email_outbox set status = 'failed' where id = (select id from outro);
update public.email_outbox set status = 'sending' where id = (select id from outro);
update public.email_outbox set status = 'failed' where id = (select id from outro);
update public.email_outbox set status = 'sending' where id = (select id from outro);
update public.email_outbox set status = 'failed' where id = (select id from outro);
update public.email_outbox set status = 'sending' where id = (select id from outro);
update public.email_outbox set status = 'failed' where id = (select id from outro);
update public.email_outbox set status = 'sending' where id = (select id from outro);
update public.email_outbox set status = 'failed' where id = (select id from outro);
select is((select attempts from public.email_outbox where id = (select id from outro)), 5, 'cinco tentativas');
select throws_ok($$ update public.email_outbox set status = 'sending' where id = (select id from outro) $$,
  '23514', null, 'depois da 5a, a linha fica em failed');
update public.email_outbox set status = 'pending' where id = (select id from outro);
select is((select attempts::text || ':' || status::text from public.email_outbox where id = (select id from outro)), '0:pending',
  'recolocar na fila zera as tentativas');
reset role;

-- Reserva concorrente: o filtro de elegibilidade e reavaliado.
create function t.reserva(alvo uuid) returns bigint language sql as $$
  with r as (update public.email_outbox set status = 'sending'
              where id = alvo and next_attempt_at <= now() returning 1)
  select count(*) from r $$;
select is(t.reserva((select id from outro)), 1::bigint, 'a primeira reserva pega a linha');
select is(t.reserva((select id from outro)), 0::bigint, 'a segunda, com o mesmo filtro, nao pega');

-- ---------------------------------------------------------------------------
-- Cron de retentativa
-- ---------------------------------------------------------------------------

insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key, created_at, next_attempt_at)
values (t.uid('ana'), 'ana@emails.test', 'task_assigned', '{}', 'velho', now() - interval '3 days', now() - interval '3 days');
select t.nova_transacao();
delete from net.http_request_queue where url = 'https://worker.test/api/internal/send-email';
select app_private.retry_emails();
select is((select status::text from public.email_outbox where dedupe_key = 'velho'), 'skipped',
  'o que ficou dois dias na fila e descartado');
select is(t.chamadas(), 1::bigint, 'havendo linha pronta, o cron chama o Worker');

update public.email_outbox set status = 'sending' where status in ('pending', 'failed');
delete from net.http_request_queue where url = 'https://worker.test/api/internal/send-email';
select app_private.retry_emails();
select is(t.chamadas(), 0::bigint, 'sem nada pronto, o cron nao chama o Worker');
select isnt_empty($$ select 1 from cron.job where jobname = 'email-retry' and schedule = '* * * * *' $$,
  'o cron de retentativa roda a cada minuto');
select isnt_empty($$ select 1 from cron.job where jobname = 'email-due-reminders' and schedule = '0 11 * * *' $$,
  'os lembretes rodam as 11:00 UTC, 08:00 em Sao Paulo');

-- ---------------------------------------------------------------------------
-- Lembretes de prazo e resumo diario. "Hoje" e 10/11/2026.
-- ---------------------------------------------------------------------------

update public.tasks set due_date = '2026-11-11' where id = t.task(5);  -- amanha
update public.tasks set due_date = '2026-11-09' where id = t.task(6);  -- 1 dia de atraso
update public.tasks set due_date = '2026-11-08' where id = t.task(7);  -- 2 dias: nao avisa
update public.tasks set due_date = '2026-11-06' where id = t.task(8);  -- 4 dias: avisa
update public.tasks set due_date = '2026-11-11', state_id = t.estado('Concluída') where id = t.task(9);
insert into public.task_assignees (task_id, user_id)
select t.task(n), u from generate_series(5, 9) n, unnest(array[t.uid('membro'), t.uid('ana')]) u;
update public.notification_preferences set daily_digest = true where user_id = t.uid('ana');
update public.notification_preferences set email_due_reminders = true where user_id = t.uid('membro');
delete from public.email_outbox where template in ('task_due_soon', 'task_overdue', 'daily_digest');

select app_private.enqueue_due_reminders('2026-11-10');

select is(t.fila('membro', 'task_due_soon'), 1::bigint, 'prazo amanha avisa o responsavel');
select is(t.fila('membro', 'task_overdue'), 2::bigint, 'atraso avisa no 1o dia e a cada 3 dias');
select is((select array_agg((payload ->> 'days_late')::int order by (payload ->> 'days_late')::int)
             from public.email_outbox where user_id = t.uid('membro') and template = 'task_overdue'),
  array[1, 4], 'com 1 e 4 dias de atraso');
select is((select count(*) from public.email_outbox where payload ->> 'task_id' = t.task(9)::text
             and template in ('task_due_soon', 'task_overdue')), 0::bigint,
  'task concluida nao gera lembrete');
select is(t.fila('ana', 'task_due_soon') + t.fila('ana', 'task_overdue'), 0::bigint,
  'quem ligou o resumo nao recebe os avisos individuais');
select is((select count(*) from public.notifications where user_id = t.uid('ana') and type in ('due_soon', 'overdue')), 3::bigint,
  'mas o sino recebe');
select is(t.fila('ana', 'daily_digest'), 1::bigint, 'e recebe o resumo');
select is((select jsonb_array_length(payload -> 'overdue') || ':' || jsonb_array_length(payload -> 'due_tomorrow')
                  || ':' || jsonb_array_length(payload -> 'due_today')
             from public.email_outbox where user_id = t.uid('ana') and template = 'daily_digest'),
  '3:1:0', 'o resumo lista 3 atrasadas e 1 para amanha');
select is(t.fila('membro', 'daily_digest'), 0::bigint, 'quem nao ligou o resumo nao recebe');

select app_private.enqueue_due_reminders('2026-11-10');
select is((select count(*) from public.email_outbox where template in ('task_due_soon', 'task_overdue', 'daily_digest')
             and user_id::text like 'a6%'), 4::bigint,
  'rodar de novo no mesmo dia nao repete e-mail');
select is((select count(*) from public.notifications where type in ('due_soon', 'overdue') and user_id::text like 'a6%'), 6::bigint,
  'nem notificacao');

-- ---------------------------------------------------------------------------
-- Log: cada um ve os seus, dono e admin veem todos, ninguem escreve
-- ---------------------------------------------------------------------------

select t.login(t.uid('membro'));
select is((select count(*) from public.email_outbox where user_id <> t.uid('membro')), 0::bigint,
  'membro so ve os proprios e-mails');
select ok((select count(*) from public.email_outbox) > 0, 'e ve os seus');
select throws_ok($$ update public.email_outbox set status = 'pending' $$, '42501', null, 'membro nao altera a fila');
select throws_ok($$ insert into public.email_outbox (to_email, template, payload, dedupe_key)
                    values ('x@emails.test', 'task_assigned', '{}', 'x') $$, '42501', null, 'nem insere');
select t.logout();

select t.login(t.uid('fora'));
select is((select count(*) from public.email_outbox), 0::bigint, 'quem nao recebeu nada nao ve nada');
select t.logout();

select t.login(t.uid('admin'));
select is((select count(distinct user_id) from public.email_outbox), 3::bigint, 'admin do workspace ve os e-mails de todos');
select t.logout();

-- ---------------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('authenticated', 'app_private.call_email_worker()', 'execute'),
  'authenticated nao chama o Worker');
select ok(not has_function_privilege('authenticated', 'app_private.enqueue_due_reminders(date)', 'execute')
      and not has_function_privilege('anon', 'app_private.retry_emails()', 'execute'),
  'nem roda os crons');
select ok(has_table_privilege('service_role', 'public.email_outbox', 'update'), 'a service role atualiza a fila');

select * from finish();
rollback;
