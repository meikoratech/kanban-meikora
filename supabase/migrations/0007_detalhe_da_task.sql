-- Fase 5: detalhe da task. Canal do comentario, atividade de labels e anexos,
-- notificacoes dentro do app (mencao, atribuicao, comentario e estado) e o bucket
-- privado de anexos. Tudo por trigger, para valer igual na web e no MCP.

-- ---------------------------------------------------------------------------
-- 1. Comentarios: o canal (web ou mcp) e gravado pelo banco, como na atividade.
--    O grant de insert cobre a coluna, entao o valor enviado nunca e aceito.
-- ---------------------------------------------------------------------------

-- Comentarios anteriores ficam sem canal: nao da para saber de onde vieram.
alter table public.task_comments add column source text
  check (source in ('web', 'mcp', 'system'));

create function app_private.comment_source() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.source := app_private.activity_source();
    new.edited_at := null;
  else
    new.source := old.source;
    new.edited_at := case when new.body_md is distinct from old.body_md then now() else old.edited_at end;
  end if;
  return new;
end $$;
create trigger task_comments_source before insert or update on public.task_comments
  for each row execute function app_private.comment_source();

-- Editar o comentario tambem atualiza o painel aberto.
create trigger task_comments_touch_task_update after update of body_md on public.task_comments
  for each row execute function app_private.touch_task();

-- ---------------------------------------------------------------------------
-- 2. Atividade de labels e anexos. Os valores ficam legiveis, como na 0006.
-- ---------------------------------------------------------------------------

create function app_private.label_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tarefa uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  nome text;
begin
  select l.name into nome from public.labels l
   where l.id = case when tg_op = 'DELETE' then old.label_id else new.label_id end;
  -- Apagar a task ou a label apaga a ligacao em cascata: nao ha o que registrar.
  if nome is null or not exists (select 1 from public.tasks t where t.id = tarefa) then
    return null;
  end if;

  insert into public.task_activity (task_id, actor_id, source, verb, field, old_value, new_value)
  values (tarefa, auth.uid(), app_private.activity_source(),
          case when tg_op = 'DELETE' then 'unlabeled' else 'labeled' end, 'label',
          case when tg_op = 'DELETE' then nome end,
          case when tg_op = 'DELETE' then null else nome end);
  return null;
end $$;
create trigger task_labels_audit after insert or delete on public.task_labels
  for each row execute function app_private.label_audit();

create function app_private.attachment_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tarefa uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  nome text := case when tg_op = 'DELETE' then old.file_name else new.file_name end;
begin
  if not exists (select 1 from public.tasks t where t.id = tarefa) then
    return null;
  end if;
  insert into public.task_activity (task_id, actor_id, source, verb, field, old_value, new_value)
  values (tarefa, auth.uid(), app_private.activity_source(),
          case when tg_op = 'DELETE' then 'detached' else 'attached' end, 'attachment',
          case when tg_op = 'DELETE' then nome end,
          case when tg_op = 'DELETE' then null else nome end);
  return null;
end $$;
create trigger task_attachments_audit after insert or delete on public.task_attachments
  for each row execute function app_private.attachment_audit();

create trigger task_attachments_touch_task after insert or delete on public.task_attachments
  for each row execute function app_private.touch_task();

-- ---------------------------------------------------------------------------
-- 3. Anexos. O arquivo fica em attachments/<task_id>/<nome-aleatorio>, e o acesso
--    ao arquivo segue o acesso a task da pasta. A linha so entra se o arquivo ja
--    foi enviado para a pasta da propria task; tamanho e tipo vem do Storage.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Task da pasta, ou null quando o caminho nao segue o formato. Nunca da erro de
-- conversao, para a policy recusar em vez de quebrar.
create function app_private.attachment_task(path text) returns uuid
language sql immutable set search_path = '' as $$
  select case
           when split_part(path, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and split_part(path, '/', 2) <> '' and split_part(path, '/', 3) = ''
           then split_part(path, '/', 1)::uuid
         end;
$$;

create function app_private.attachment_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb;
begin
  if app_private.attachment_task(new.storage_path) is distinct from new.task_id then
    raise exception 'O arquivo não está na pasta da task' using errcode = '23514';
  end if;
  select o.metadata into meta from storage.objects o
   where o.bucket_id = 'attachments' and o.name = new.storage_path;
  if not found then
    raise exception 'O arquivo não foi enviado' using errcode = '23514';
  end if;
  new.size_bytes := (meta ->> 'size')::bigint;
  new.mime_type := meta ->> 'mimetype';
  new.uploaded_by := auth.uid();
  return new;
end $$;
create trigger task_attachments_fill before insert on public.task_attachments
  for each row execute function app_private.attachment_fill();

alter table public.task_attachments alter column uploaded_by set default auth.uid();
alter table public.task_attachments add constraint task_attachments_file_name_check
  check (char_length(file_name) between 1 and 255);
create index task_attachments_task_idx on public.task_attachments (task_id, created_at);

create policy attachments_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'attachments'
         and app_private.can_read_task(app_private.attachment_task(name)));
create policy attachments_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments'
              and app_private.can_write_task(app_private.attachment_task(name)));
create policy attachments_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments'
         and app_private.can_write_task(app_private.attachment_task(name)));

-- ---------------------------------------------------------------------------
-- 4. Notificacoes dentro do app. Ninguem recebe aviso da propria acao, e so
--    recebe quem tem acesso ao projeto. Mencao e o link [@Nome](mention:<uuid>),
--    Markdown valido que o editor mostra como "@Nome".
-- ---------------------------------------------------------------------------

alter table public.notifications add constraint notifications_type_check
  check (type in ('assigned', 'commented', 'mentioned', 'state_changed', 'due_soon', 'overdue'));

create function app_private.mentioned_ids(body text) returns uuid[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct m[1]::uuid), '{}')
    from regexp_matches(coalesce(body, ''),
      '\[@[^\]]*\]\(mention:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)', 'g') m;
$$;

-- Trecho do comentario sem a sintaxe da mencao: "[@Ana](mention:...)" vira "@Ana".
create function app_private.comment_excerpt(body text) returns text
language sql immutable set search_path = '' as $$
  select left(regexp_replace(
           regexp_replace(body, '\[(@[^\]]*)\]\(mention:[0-9a-f-]{36}\)', '\1', 'g'),
           '\s+', ' ', 'g'), 140);
$$;

create function app_private.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  projeto uuid;
  ator uuid := new.author_id;
  novos uuid[] := app_private.mentioned_ids(new.body_md);
  trecho text := app_private.comment_excerpt(new.body_md);
begin
  select t.project_id into projeto from public.tasks t where t.id = new.task_id;

  if tg_op = 'UPDATE' then
    -- Editar so avisa quem entrou agora na mencao.
    novos := array(select unnest(novos) except select unnest(app_private.mentioned_ids(old.body_md)));
  end if;

  insert into public.notifications (user_id, task_id, type, actor_id, payload)
  select u, new.task_id, 'mentioned', ator, jsonb_build_object('comment_id', new.id, 'excerpt', trecho)
    from unnest(novos) u
   where u <> ator and app_private.project_role_for(projeto, u) is not null;

  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, task_id, type, actor_id, payload)
    select a.user_id, new.task_id, 'commented', ator, jsonb_build_object('comment_id', new.id, 'excerpt', trecho)
      from public.task_assignees a
     where a.task_id = new.task_id and a.user_id <> ator and not (a.user_id = any (novos))
       and app_private.project_role_for(projeto, a.user_id) is not null;
  end if;
  return null;
end $$;
create trigger task_comments_notify after insert or update of body_md on public.task_comments
  for each row execute function app_private.notify_comment();

create function app_private.notify_assigned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from auth.uid() then
    insert into public.notifications (user_id, task_id, type, actor_id)
    values (new.user_id, new.task_id, 'assigned', auth.uid());
  end if;
  return null;
end $$;
create trigger task_assignees_notify after insert on public.task_assignees
  for each row execute function app_private.notify_assigned();

create function app_private.notify_state_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  nome text;
begin
  select s.name into nome from public.states s where s.id = new.state_id;
  insert into public.notifications (user_id, task_id, type, actor_id, payload)
  select a.user_id, new.id, 'state_changed', auth.uid(), jsonb_build_object('state', nome)
    from public.task_assignees a
   where a.task_id = new.id and a.user_id is distinct from auth.uid();
  return null;
end $$;
create trigger tasks_notify_state after update of state_id on public.tasks
  for each row when (old.state_id is distinct from new.state_id)
  execute function app_private.notify_state_changed();

-- O sino ouve as proprias notificacoes. A policy de select filtra por pessoa.
alter publication supabase_realtime add table public.notifications;

-- Chaves estrangeiras sem indice: apagar task ou pessoa varreria a tabela.
create index notifications_task_idx on public.notifications (task_id);
create index notifications_actor_idx on public.notifications (actor_id);

-- ---------------------------------------------------------------------------
-- 5. Privilegios. So as funcoes usadas nas policies do Storage precisam de
--    execute para authenticated; o resto roda apenas dentro de triggers.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.comment_source(),
  app_private.label_audit(),
  app_private.attachment_audit(),
  app_private.attachment_task(text),
  app_private.attachment_fill(),
  app_private.mentioned_ids(text),
  app_private.comment_excerpt(text),
  app_private.notify_comment(),
  app_private.notify_assigned(),
  app_private.notify_state_changed()
from public, anon, authenticated;

grant execute on function app_private.attachment_task(text) to authenticated;
