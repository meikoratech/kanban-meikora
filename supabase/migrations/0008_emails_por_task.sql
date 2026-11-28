-- Fase 6: e-mails por task. Cada notificacao da fase 5 (atribuicao, comentario,
-- mencao e estado) e cada lembrete de prazo vira uma linha na email_outbox, se a
-- preferencia da pessoa deixar. O Worker da Cloudflare envia; o banco chama o
-- Worker por pg_net, com o segredo no Vault, e o pg_cron cobre falhas e lembretes.
--
-- O schema public continua sem funcoes: o Worker reserva as linhas com um update
-- condicional pela API (service role), e um trigger decide tentativas, prazo da
-- proxima tentativa e o que pode mudar.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------------
-- 1. Fila. Template conhecido, chave de deduplicacao obrigatoria e indice para
--    o log de cada pessoa.
-- ---------------------------------------------------------------------------

alter table public.email_outbox add constraint email_outbox_template_check
  check (template in ('task_assigned', 'task_commented', 'task_mentioned', 'task_state_changed',
                      'task_due_soon', 'task_overdue', 'daily_digest'));
alter table public.email_outbox alter column dedupe_key set not null;
create index email_outbox_user_idx on public.email_outbox (user_id, created_at desc);
create index email_outbox_created_idx on public.email_outbox (created_at desc);

-- Quem envia e o Worker, com a service role. O trigger garante as regras mesmo
-- assim: so o status, o erro e o id do provedor mudam, e o que ja saiu nao volta.
--   sending: reserva. Conta a tentativa e segura a linha por 10 minutos.
--   sent:    so a partir de sending.
--   failed:  so a partir de sending. Proxima tentativa em 2^tentativas minutos.
--   skipped: desistencia (payload invalido ou expirou).
--   pending: recoloca na fila do zero.
create function app_private.email_outbox_transition() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'sent' then
    raise exception 'O e-mail já foi enviado' using errcode = '23514';
  end if;
  if new.status in ('sent', 'failed') and old.status <> 'sending' then
    raise exception 'O e-mail não estava reservado' using errcode = '23514';
  end if;

  new.id := old.id;
  new.user_id := old.user_id;
  new.to_email := old.to_email;
  new.template := old.template;
  new.payload := old.payload;
  new.dedupe_key := old.dedupe_key;
  new.created_at := old.created_at;
  new.attempts := old.attempts;
  new.next_attempt_at := old.next_attempt_at;
  new.sent_at := null;

  case new.status
    when 'sending' then
      if old.attempts >= 5 then
        raise exception 'O e-mail esgotou as tentativas' using errcode = '23514';
      end if;
      new.attempts := old.attempts + 1;
      new.next_attempt_at := now() + interval '10 minutes';
      new.provider_id := null;
      new.last_error := old.last_error;
    when 'sent' then
      new.sent_at := now();
      new.last_error := null;
    when 'failed' then
      new.last_error := left(coalesce(new.last_error, 'Erro desconhecido'), 500);
      new.next_attempt_at := now() + make_interval(mins => power(2, old.attempts)::int);
      new.provider_id := null;
    when 'skipped' then
      new.last_error := left(new.last_error, 500);
      new.provider_id := null;
    when 'pending' then
      new.attempts := 0;
      new.next_attempt_at := now();
      new.last_error := null;
      new.provider_id := null;
  end case;
  return new;
end $$;
create trigger email_outbox_transition before update on public.email_outbox
  for each row execute function app_private.email_outbox_transition();

-- ---------------------------------------------------------------------------
-- 2. Chamada ao Worker. URL e segredo ficam no Vault, porque mudam por ambiente.
--    Sem os dois, nao chama nada (ambiente sem e-mail configurado). O pg_net so
--    envia depois do commit: rollback nao chama o Worker.
-- ---------------------------------------------------------------------------

create function app_private.call_email_worker() returns void
language plpgsql security definer set search_path = '' as $$
declare
  destino text;
  segredo text;
begin
  select s.decrypted_secret into destino from vault.decrypted_secrets s where s.name = 'email_worker_url';
  select s.decrypted_secret into segredo from vault.decrypted_secrets s where s.name = 'email_webhook_secret';
  if destino is null or segredo is null then
    return;
  end if;
  perform net.http_post(
    url := destino,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-webhook-secret', segredo),
    timeout_milliseconds := 30000);
end $$;

-- Uma chamada por transacao: um comentario para tres responsaveis gera tres linhas,
-- e a primeira chamada ja encontra as tres.
create function app_private.kick_email_worker() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.email_worker_kicked', true) = 'sim' then
    return null;
  end if;
  if exists (select 1 from novos n where n.status = 'pending' and n.next_attempt_at <= now()) then
    perform set_config('app.email_worker_kicked', 'sim', true);
    perform app_private.call_email_worker();
  end if;
  return null;
end $$;
create trigger email_outbox_kick after insert on public.email_outbox
  referencing new table as novos
  for each statement execute function app_private.kick_email_worker();

-- Cron de cada minuto. So chama o Worker quando ha o que enviar, e desiste do que
-- ficou dois dias na fila (por exemplo, provedor sem configurar): ninguem quer o
-- aviso de uma atribuicao antiga.
create function app_private.retry_emails() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.email_outbox o
     set status = 'skipped', last_error = 'Expirou: ficou dois dias sem envio'
   where o.status in ('pending', 'failed', 'sending') and o.attempts < 5
     and o.created_at < now() - interval '2 days';

  if exists (select 1 from public.email_outbox o
              where o.status in ('pending', 'failed', 'sending') and o.attempts < 5
                and o.next_attempt_at <= now()) then
    perform app_private.call_email_worker();
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Conteudo. O e-mail leva uma copia dos dados da task no momento do aviso,
--    para o Worker so renderizar, sem consultar o banco.
-- ---------------------------------------------------------------------------

-- Texto corrido de ate n caracteres, sem a sintaxe do Markdown: mencao vira @Nome
-- e link vira o texto do link.
create function app_private.plain_excerpt(body text, n integer) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(body, ''),
           '\[(@[^\]]*)\]\(mention:[0-9a-f-]{36}\)', '\1', 'g'),
           '!?\[([^\]]*)\]\([^)]*\)', '\1', 'g'),
           '(^|\n)\s*(#{1,6}|>|[-*+] \[[ xX]\]|[-*+]|\d+\.)\s', '\1', 'g'),
           '\*+|`+|~~', '', 'g'),
           '\s+', ' ', 'g')), n), '');
$$;

create function app_private.person_name(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = u;
$$;

create function app_private.email_task_payload(tarefa uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'task_id', t.id,
           'identifier', pr.identifier || '-' || t.sequence_id,
           'project_identifier', pr.identifier,
           'sequence_id', t.sequence_id,
           'project', pr.name,
           'title', t.title,
           'state', s.name,
           'priority', t.priority,
           'due_date', t.due_date,
           'excerpt', app_private.plain_excerpt(t.description_md, 300))
    from public.tasks t
    join public.projects pr on pr.id = t.project_id
    join public.states s on s.id = t.state_id
   where t.id = tarefa;
$$;

-- ---------------------------------------------------------------------------
-- 4. O que chega por e-mail. Decisao de 06/11/2026: so a task nova e as
--    etapas que importam (em andamento, concluida e a volta de em andamento para
--    pendente). Comentario, mencao, lembrete e resumo ficam desligados por padrao,
--    e cada pessoa pode ligar. O sino continua recebendo tudo.
-- ---------------------------------------------------------------------------

alter table public.notification_preferences
  alter column email_commented set default false,
  alter column email_mentioned set default false,
  alter column email_state_changed set default true,
  alter column email_due_reminders set default false;
-- Ninguem tinha onde mudar as preferencias ate esta fase: vale o novo padrao.
update public.notification_preferences
   set email_commented = false, email_mentioned = false,
       email_state_changed = true, email_due_reminders = false;

-- Mudanca de estado: avisa os responsaveis e quem criou a task (o plano ja previa
-- os dois), com o grupo antigo e o novo para o e-mail escolher a etapa.
create or replace function app_private.notify_state_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  novo public.states;
  antigo public.state_group;
begin
  select * into novo from public.states s where s.id = new.state_id;
  select s."group" into antigo from public.states s where s.id = old.state_id;
  insert into public.notifications (user_id, task_id, type, actor_id, payload)
  select u.user_id, new.id, 'state_changed', auth.uid(),
         jsonb_build_object('state', novo.name, 'group', novo."group", 'old_group', antigo)
    from (select a.user_id from public.task_assignees a where a.task_id = new.id
          union
          select new.created_by where new.created_by is not null) u
   where u.user_id is distinct from auth.uid()
     and app_private.project_role_for(new.project_id, u.user_id) is not null;
  return null;
end $$;

-- Etapa que vale e-mail, ou null.
create function app_private.email_stage(novo text, antigo text) returns text
language sql immutable set search_path = '' as $$
  select case
           when novo = 'started' and antigo is distinct from 'started' then 'started'
           when novo = 'completed' and antigo is distinct from 'completed' then 'completed'
           when antigo = 'started' and novo in ('unstarted', 'backlog') then 'reopened'
         end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Da notificacao para a fila. As regras de quem recebe ja estao nos triggers
--    (ninguem e avisado da propria acao, so quem tem acesso ao projeto). Aqui
--    entram a preferencia, a etapa e a deduplicacao.
-- ---------------------------------------------------------------------------

create function app_private.notification_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pref public.notification_preferences;
  quer boolean;
  destino text;
  dados jsonb;
  comentario text;
  chave text;
  etapa text;
begin
  if new.task_id is null or new.actor_id is not distinct from new.user_id then
    return null;
  end if;

  select * into pref from public.notification_preferences np where np.user_id = new.user_id;
  quer := case new.type
            when 'assigned' then coalesce(pref.email_assigned, true)
            when 'commented' then coalesce(pref.email_commented, false)
            when 'mentioned' then coalesce(pref.email_mentioned, false)
            when 'state_changed' then coalesce(pref.email_state_changed, true)
            -- O resumo diario substitui os avisos individuais de prazo.
            when 'due_soon' then coalesce(pref.email_due_reminders, false) and not coalesce(pref.daily_digest, false)
            when 'overdue' then coalesce(pref.email_due_reminders, false) and not coalesce(pref.daily_digest, false)
            else false
          end;
  if not quer then
    return null;
  end if;
  if new.type = 'state_changed' then
    etapa := app_private.email_stage(new.payload ->> 'group', new.payload ->> 'old_group');
    if etapa is null then
      return null;
    end if;
  end if;

  select p.email into destino from public.profiles p where p.id = new.user_id;
  dados := app_private.email_task_payload(new.task_id);
  if destino is null or dados is null then
    return null;
  end if;

  if new.type in ('commented', 'mentioned') then
    select c.body_md into comentario from public.task_comments c where c.id = (new.payload ->> 'comment_id')::uuid;
    dados := dados || jsonb_build_object('excerpt', app_private.plain_excerpt(comentario, 300));
  end if;
  dados := dados || jsonb_build_object(
    'notification_id', new.id,
    'actor', app_private.person_name(new.actor_id),
    'new_state', new.payload ->> 'state',
    'stage', etapa,
    'days_late', (new.payload ->> 'days_late')::integer);

  chave := case new.type
             when 'assigned' then format('assigned:%s:%s:%s', new.task_id, new.user_id,
                                         floor(extract(epoch from new.created_at))::bigint)
             when 'commented' then format('comment:%s:%s', new.payload ->> 'comment_id', new.user_id)
             when 'mentioned' then format('mention:%s:%s', new.payload ->> 'comment_id', new.user_id)
             when 'state_changed' then format('state:%s:%s:%s:%s', new.task_id, etapa,
                                              new.user_id, to_char(new.created_at, 'YYYYMMDDHH24MI'))
             when 'due_soon' then format('due:%s:%s:%s', new.task_id, new.user_id, new.payload ->> 'due_date')
             when 'overdue' then format('overdue:%s:%s:%s', new.task_id, new.user_id, new.payload ->> 'date')
           end;

  insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
  values (new.user_id, destino, 'task_' || new.type, dados, chave)
  on conflict (dedupe_key) do nothing;
  return null;
end $$;
create trigger notifications_email after insert on public.notifications
  for each row execute function app_private.notification_email();

-- ---------------------------------------------------------------------------
-- 6. Lembretes de prazo e resumo diario (cron as 08:00 de Sao Paulo). O dia e o
--    de Sao Paulo, e o parametro existe para os testes.
--    Prazo amanha: aviso aos responsaveis. Atrasada: no 1o dia e a cada 3 dias.
--    Resumo: so para quem ligou, e so quando ha algo para contar.
-- ---------------------------------------------------------------------------

create function app_private.enqueue_due_reminders(hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Tasks abertas, de projeto ativo, de quem ainda tem acesso ao projeto.
  create temporary table if not exists pg_temp.lembrete_tasks (
    task_id uuid, user_id uuid, due_date date
  ) on commit drop;
  truncate pg_temp.lembrete_tasks;
  insert into pg_temp.lembrete_tasks
  select t.id, a.user_id, t.due_date
    from public.tasks t
    join public.projects pr on pr.id = t.project_id and pr.archived_at is null
    join public.states s on s.id = t.state_id and s."group" not in ('completed', 'cancelled')
    join public.task_assignees a on a.task_id = t.id
   where t.archived_at is null and t.due_date is not null and t.due_date <= hoje + 1
     and app_private.project_role_for(t.project_id, a.user_id) is not null;

  insert into public.notifications (user_id, task_id, type, payload)
  select l.user_id, l.task_id, 'due_soon', jsonb_build_object('due_date', l.due_date)
    from pg_temp.lembrete_tasks l
   where l.due_date = hoje + 1
     and not exists (select 1 from public.notifications n
                      where n.user_id = l.user_id and n.task_id = l.task_id and n.type = 'due_soon'
                        and n.payload ->> 'due_date' = l.due_date::text);

  insert into public.notifications (user_id, task_id, type, payload)
  select l.user_id, l.task_id, 'overdue',
         jsonb_build_object('due_date', l.due_date, 'date', hoje, 'days_late', hoje - l.due_date)
    from pg_temp.lembrete_tasks l
   where l.due_date < hoje and (hoje - l.due_date - 1) % 3 = 0
     and not exists (select 1 from public.notifications n
                      where n.user_id = l.user_id and n.task_id = l.task_id and n.type = 'overdue'
                        and n.payload ->> 'date' = hoje::text);

  insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
  select p.id, p.email, 'daily_digest',
         jsonb_build_object(
           'date', hoje,
           'overdue', coalesce(r.atrasadas, '[]'::jsonb),
           'due_today', coalesce(r.de_hoje, '[]'::jsonb),
           'due_tomorrow', coalesce(r.amanha, '[]'::jsonb),
           'unread', coalesce(r.nao_lidas, 0)),
         format('digest:%s:%s', p.id, hoje)
    from public.notification_preferences np
    join public.profiles p on p.id = np.user_id
    cross join lateral (
      select
        (select jsonb_agg(app_private.email_task_payload(l.task_id) order by l.due_date)
           from (select * from pg_temp.lembrete_tasks l where l.user_id = p.id and l.due_date < hoje
                  order by l.due_date limit 20) l) as atrasadas,
        (select jsonb_agg(app_private.email_task_payload(l.task_id))
           from (select * from pg_temp.lembrete_tasks l where l.user_id = p.id and l.due_date = hoje
                  limit 20) l) as de_hoje,
        (select jsonb_agg(app_private.email_task_payload(l.task_id))
           from (select * from pg_temp.lembrete_tasks l where l.user_id = p.id and l.due_date = hoje + 1
                  limit 20) l) as amanha,
        (select count(*)::integer from public.notifications n
          where n.user_id = p.id and n.read_at is null
            and n.created_at > now() - interval '1 day'
            and n.type not in ('due_soon', 'overdue')) as nao_lidas
    ) r
   where np.daily_digest
     and (r.atrasadas is not null or r.de_hoje is not null or r.amanha is not null or r.nao_lidas > 0)
  on conflict (dedupe_key) do nothing;
end $$;

-- 11:00 UTC = 08:00 em Sao Paulo (sem horario de verao desde 2019).
select cron.schedule('email-retry', '* * * * *', 'select app_private.retry_emails()');
select cron.schedule('email-due-reminders', '0 11 * * *', 'select app_private.enqueue_due_reminders()');

-- ---------------------------------------------------------------------------
-- 7. Log de e-mails. Cada pessoa le os proprios; dono e admin do workspace leem os
--    de quem esta no workspace. Escrita so pela service role.
-- ---------------------------------------------------------------------------

create function app_private.can_read_email_of(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = (select auth.uid())
      or exists (select 1
                   from public.workspace_members mine
                   join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
                  where mine.user_id = (select auth.uid()) and mine.role in ('owner', 'admin')
                    and theirs.user_id = u);
$$;

grant select on public.email_outbox to authenticated;
create policy email_outbox_select on public.email_outbox for select to authenticated
  using (app_private.can_read_email_of(user_id));

-- ---------------------------------------------------------------------------
-- 8. Privilegios. So a funcao da policy e executavel por authenticated.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.email_outbox_transition(),
  app_private.call_email_worker(),
  app_private.kick_email_worker(),
  app_private.retry_emails(),
  app_private.plain_excerpt(text, integer),
  app_private.person_name(uuid),
  app_private.email_task_payload(uuid),
  app_private.notification_email(),
  app_private.notify_state_changed(),
  app_private.email_stage(text, text),
  app_private.enqueue_due_reminders(date),
  app_private.can_read_email_of(uuid)
from public, anon, authenticated;

grant execute on function app_private.can_read_email_of(uuid) to authenticated;
