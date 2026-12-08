-- Duas coisas pequenas, sem mudar nada que ja existe:
--
-- 1. Capa no card: a primeira imagem anexada da descricao vira `cover_path`, uma
--    coluna gerada. O board le so o caminho, nunca a descricao inteira, e o
--    navegador assina a URL com o token da pessoa (a policy do bucket decide).
-- 2. Mencao na descricao: "[@Nome](mention:<uuid>)" na descricao avisa a pessoa,
--    igual ao comentario. Editar so avisa quem entrou agora na mencao. Ninguem
--    recebe aviso da propria acao, e so recebe quem tem acesso ao projeto.

-- ---------------------------------------------------------------------------
-- 1. Capa
-- ---------------------------------------------------------------------------

alter table public.tasks
  add column cover_path text generated always as
    (substring(description_md from '!\[[^\]]*\]\(attachment:([^)[:space:]]+)\)')) stored;

-- ---------------------------------------------------------------------------
-- 2. Mencao na descricao
-- ---------------------------------------------------------------------------

create function app_private.notify_description_mention() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
  novos uuid[] := app_private.mentioned_ids(new.description_md);
begin
  if tg_op = 'UPDATE' then
    novos := array(select unnest(novos) except select unnest(app_private.mentioned_ids(old.description_md)));
  end if;
  if cardinality(novos) = 0 then
    return null;
  end if;

  insert into public.notifications (user_id, task_id, type, actor_id, payload)
  select u, new.id, 'mentioned', ator,
         jsonb_build_object('in_description', true, 'excerpt', app_private.comment_excerpt(new.description_md))
    from unnest(novos) u
   where u is distinct from ator and app_private.project_role_for(new.project_id, u) is not null;
  return null;
end $$;

create trigger tasks_notify_description_mention after insert or update of description_md on public.tasks
  for each row execute function app_private.notify_description_mention();

-- O e-mail de mencao na descricao nao tem comentario: o trecho vem da propria
-- notificacao, e a chave nao pode depender de comment_id. O resto e o da 0008.
create or replace function app_private.notification_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pref public.notification_preferences;
  quer boolean;
  destino text;
  dados jsonb;
  comentario text;
  chave text;
  etapa text;
  na_descricao boolean := coalesce((new.payload ->> 'in_description')::boolean, false);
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

  if na_descricao then
    dados := dados || jsonb_build_object('excerpt', left(new.payload ->> 'excerpt', 300), 'in_description', true);
  elsif new.type in ('commented', 'mentioned') then
    select c.body_md into comentario from public.task_comments c where c.id = (new.payload ->> 'comment_id')::uuid;
    dados := dados || jsonb_build_object('excerpt', app_private.plain_excerpt(comentario, 300));
  end if;
  dados := dados || jsonb_build_object(
    'notification_id', new.id,
    'actor', app_private.person_name(new.actor_id),
    'new_state', new.payload ->> 'state',
    'stage', etapa,
    'days_late', (new.payload ->> 'days_late')::integer);

  chave := case
             when na_descricao then format('mention:description:%s:%s', new.id, new.user_id)
             else case new.type
               when 'assigned' then format('assigned:%s:%s:%s', new.task_id, new.user_id,
                                           floor(extract(epoch from new.created_at))::bigint)
               when 'commented' then format('comment:%s:%s', new.payload ->> 'comment_id', new.user_id)
               when 'mentioned' then format('mention:%s:%s', new.payload ->> 'comment_id', new.user_id)
               when 'state_changed' then format('state:%s:%s:%s:%s', new.task_id, etapa,
                                                new.user_id, to_char(new.created_at, 'YYYYMMDDHH24MI'))
               when 'due_soon' then format('due:%s:%s:%s', new.task_id, new.user_id, new.payload ->> 'due_date')
               when 'overdue' then format('overdue:%s:%s:%s', new.task_id, new.user_id, new.payload ->> 'date')
             end
           end;

  insert into public.email_outbox (user_id, to_email, template, payload, dedupe_key)
  values (new.user_id, destino, 'task_' || new.type, dados, chave)
  on conflict (dedupe_key) do nothing;
  return null;
end $$;

revoke all on function
  app_private.notify_description_mention(),
  app_private.notification_email()
from public, anon, authenticated;
