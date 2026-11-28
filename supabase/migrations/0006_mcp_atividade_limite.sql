-- Fase 4: o que o servidor MCP precisa no banco. Antecipa da fase 5 so os triggers
-- de atividade (task_audit e assignee_audit). Notificacoes seguem na fase propria.

-- ---------------------------------------------------------------------------
-- 1. Comentarios: autor preenchido pelo banco, como em tasks. A policy continua
--    exigindo que seja auth.uid(). Comentario nao tem project_id, entao toca a task
--    para gerar o evento do Realtime.
-- ---------------------------------------------------------------------------

alter table public.task_comments alter column author_id set default auth.uid();

create trigger task_comments_touch_task after insert or delete on public.task_comments
  for each row execute function app_private.touch_task();

-- ---------------------------------------------------------------------------
-- 2. Atividade. Os valores ficam legiveis (nome do estado, nome da pessoa): o
--    historico nao muda quando o estado e renomeado, e o MCP nao devolve UUID.
-- ---------------------------------------------------------------------------

-- O historico sobrevive a saida de quem fez a mudanca.
alter table public.task_activity drop constraint task_activity_actor_id_fkey;
alter table public.task_activity add constraint task_activity_actor_id_fkey
  foreign key (actor_id) references public.profiles(id) on delete set null;

-- Tokens do servidor OAuth carregam client_id. Sem usuario, foi o proprio sistema.
create function app_private.activity_source() returns text
language sql stable set search_path = '' as $$
  select case
           when auth.jwt() ->> 'client_id' is not null then 'mcp'
           when auth.uid() is not null then 'web'
           else 'system'
         end;
$$;

create function app_private.task_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fonte text := app_private.activity_source();
  ator uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.task_activity (task_id, actor_id, source, verb)
    values (new.id, ator, fonte, 'created');
    return null;
  end if;

  insert into public.task_activity (task_id, actor_id, source, verb, field, old_value, new_value)
  select new.id, ator, fonte, 'updated', c.campo, c.antes, c.depois
    from (values
      ('title', old.title, new.title),
      ('priority', old.priority::text, new.priority::text),
      ('due_date', old.due_date::text, new.due_date::text),
      ('start_date', old.start_date::text, new.start_date::text),
      ('state',
       (select s.name from public.states s where s.id = old.state_id and old.state_id <> new.state_id),
       (select s.name from public.states s where s.id = new.state_id and old.state_id <> new.state_id)),
      ('parent',
       (select p.identifier || '-' || t.sequence_id from public.tasks t join public.projects p on p.id = t.project_id
         where t.id = old.parent_id and old.parent_id is distinct from new.parent_id),
       (select p.identifier || '-' || t.sequence_id from public.tasks t join public.projects p on p.id = t.project_id
         where t.id = new.parent_id and old.parent_id is distinct from new.parent_id))
    ) as c(campo, antes, depois)
   where c.antes is distinct from c.depois;

  -- A descricao pode ser enorme: registra que mudou, sem guardar o texto.
  if old.description_md is distinct from new.description_md then
    insert into public.task_activity (task_id, actor_id, source, verb, field)
    values (new.id, ator, fonte, 'updated', 'description');
  end if;

  if old.archived_at is distinct from new.archived_at then
    insert into public.task_activity (task_id, actor_id, source, verb)
    values (new.id, ator, fonte, case when new.archived_at is null then 'unarchived' else 'archived' end);
  end if;
  return null;
end $$;
create trigger tasks_audit after insert or update of
    title, description_md, state_id, priority, due_date, start_date, parent_id, archived_at
  on public.tasks
  for each row execute function app_private.task_audit();

create function app_private.assignee_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tarefa uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  pessoa uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  nome text;
begin
  -- Apagar a task apaga os responsaveis em cascata: nao ha mais onde registrar, e a
  -- chave estrangeira recusaria a linha.
  if not exists (select 1 from public.tasks t where t.id = tarefa) then
    return null;
  end if;

  select coalesce(nullif(p.full_name, ''), p.email) into nome
    from public.profiles p where p.id = pessoa;

  insert into public.task_activity (task_id, actor_id, source, verb, field, old_value, new_value)
  values (tarefa, auth.uid(), app_private.activity_source(),
          case when tg_op = 'DELETE' then 'unassigned' else 'assigned' end, 'assignee',
          case when tg_op = 'DELETE' then nome end,
          case when tg_op = 'DELETE' then null else nome end);
  return null;
end $$;
create trigger task_assignees_audit after insert or delete on public.task_assignees
  for each row execute function app_private.assignee_audit();

-- ---------------------------------------------------------------------------
-- 3. Limite de taxa do MCP: 60 chamadas por minuto, por pessoa. Fica no Postgres
--    porque o Worker nao tem memoria compartilhada entre instancias, e o schema
--    public nao tem funcoes: registrar a chamada e um insert, e o trigger decide.
--    A trava por pessoa impede que chamadas simultaneas contem o mesmo espaco.
-- ---------------------------------------------------------------------------

create table public.mcp_calls (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index mcp_calls_user_created_idx on public.mcp_calls (user_id, created_at);

alter table public.mcp_calls enable row level security;
grant insert (user_id) on public.mcp_calls to authenticated;

-- Sem select: ninguem precisa ler a tabela, nem o servico (insert sem RETURNING).
create policy mcp_calls_insert on public.mcp_calls for insert to authenticated
  with check (user_id = (select auth.uid()));

create function app_private.mcp_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  limite constant integer := 60;
  janela constant interval := interval '1 minute';
  usadas integer;
  mais_antiga timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

  delete from public.mcp_calls c where c.user_id = new.user_id and c.created_at <= now() - janela;
  select count(*), min(c.created_at) into usadas, mais_antiga
    from public.mcp_calls c where c.user_id = new.user_id;

  if usadas >= limite then
    -- A dica leva os segundos de espera. O servico a repassa para o Claude.
    raise exception 'Limite de % chamadas por minuto atingido', limite
      using errcode = 'MR429',
            hint = ceil(extract(epoch from mais_antiga + janela - now()))::integer::text;
  end if;
  return new;
end $$;
create trigger mcp_calls_rate_limit before insert on public.mcp_calls
  for each row execute function app_private.mcp_rate_limit();

-- ---------------------------------------------------------------------------
-- 4. Privilegios
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.activity_source(),
  app_private.task_audit(),
  app_private.assignee_audit(),
  app_private.mcp_rate_limit()
from public, anon, authenticated;
