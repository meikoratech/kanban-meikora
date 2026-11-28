-- Fase 2: regras de tasks que valem igual para web e MCP.
-- Nada aqui cria tabela, e tudo fica em app_private, fora da API.

-- ---------------------------------------------------------------------------
-- 1. Autor por padrao: os servicos seguem no formato (db, input), sem receber o
--    usuario. As policies continuam exigindo que o valor seja auth.uid().
-- ---------------------------------------------------------------------------

alter table public.projects alter column created_by set default auth.uid();
alter table public.tasks alter column created_by set default auth.uid();
alter table public.task_assignees alter column assigned_by set default auth.uid();

-- ---------------------------------------------------------------------------
-- 2. task_completed_at. Tambem roda no insert: o grant de insert cobre a coluna,
--    entao o valor enviado por quem cria nunca e aceito.
-- ---------------------------------------------------------------------------

create function app_private.task_completed_at() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  concluido boolean;
begin
  select s."group" = 'completed' into concluido
    from public.states s where s.id = new.state_id;

  if not coalesce(concluido, false) then
    new.completed_at := null;
  elsif tg_op = 'INSERT' or old.completed_at is null then
    new.completed_at := now();
  else
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;
create trigger tasks_completed_at before insert or update of state_id on public.tasks
  for each row execute function app_private.task_completed_at();

-- Mudar o grupo de um estado muda o que "concluida" significa para as tasks dele.
create function app_private.state_group_sync_completed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new."group" = 'completed' then
    update public.tasks set completed_at = now()
     where state_id = new.id and completed_at is null;
  elsif old."group" = 'completed' then
    update public.tasks set completed_at = null
     where state_id = new.id and completed_at is not null;
  end if;
  return null;
end $$;
create trigger states_group_sync_completed after update of "group" on public.states
  for each row when (old."group" is distinct from new."group")
  execute function app_private.state_group_sync_completed();

-- ---------------------------------------------------------------------------
-- 3. Um unico estado padrao por projeto. Marcar um novo desmarca o anterior.
-- ---------------------------------------------------------------------------

create function app_private.state_single_default() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.states set is_default = false
   where project_id = new.project_id and is_default and id <> new.id;
  return new;
end $$;
create trigger states_single_default before insert or update of is_default on public.states
  for each row when (new.is_default)
  execute function app_private.state_single_default();

create unique index states_one_default_idx on public.states (project_id) where is_default;

-- ---------------------------------------------------------------------------
-- 4. Sub-tasks com um nivel so. Isso tambem impede ciclos, que a checagem de
--    guard_task_refs nao ve (A filha de B e B filha de A).
-- ---------------------------------------------------------------------------

create function app_private.guard_task_depth() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is null then
    return new;
  end if;
  if exists (select 1 from public.tasks t where t.id = new.parent_id and t.parent_id is not null)
     or exists (select 1 from public.tasks t where t.parent_id = new.id) then
    raise exception 'Sub-task não pode ter sub-tasks' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger tasks_guard_depth before insert or update of parent_id on public.tasks
  for each row execute function app_private.guard_task_depth();

-- ---------------------------------------------------------------------------
-- 5. Responsaveis e labels nao tem project_id, entao nao da para filtrar o
--    Realtime por projeto neles. Tocar na task gera o evento que as abas ouvem.
-- ---------------------------------------------------------------------------

create function app_private.touch_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks set updated_at = now()
   where id = case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  return null;
end $$;
create trigger task_assignees_touch_task after insert or delete on public.task_assignees
  for each row execute function app_private.touch_task();
create trigger task_labels_touch_task after insert or delete on public.task_labels
  for each row execute function app_private.touch_task();

-- Quem perde o acesso ao projeto deixa de ser responsavel pelas tasks dele.
-- Admin do workspace segue com acesso sem a linha em project_members.
create function app_private.unassign_on_project_exit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app_private.project_role_for(old.project_id, old.user_id) is null then
    delete from public.task_assignees ta
     using public.tasks t
     where ta.task_id = t.id and t.project_id = old.project_id and ta.user_id = old.user_id;
  end if;
  return null;
end $$;
create trigger project_members_unassign after delete on public.project_members
  for each row execute function app_private.unassign_on_project_exit();

-- ---------------------------------------------------------------------------
-- 6. Ordem do kanban. Mover grava a media dos vizinhos; quando dois cards da
--    coluna ficam a menos de 1e-6, ela e renumerada na mesma transacao. Por ser
--    trigger, vale para web e MCP e nao expoe funcao na API.
-- ---------------------------------------------------------------------------

-- Renumera com passo 65535. Empate decide pelo numero da task.
create function app_private.rebalance_column(p_project uuid, p_state uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.tasks t
    where t.project_id = p_project and t.state_id = p_state and t.archived_at is null
    order by t.id
    for update;

  update public.tasks t
     set sort_order = o.posicao * 65535
    from (
      select x.id, row_number() over (order by x.sort_order, x.sequence_id) as posicao
        from public.tasks x
       where x.project_id = p_project and x.state_id = p_state and x.archived_at is null
    ) o
   where t.id = o.id and t.sort_order is distinct from o.posicao * 65535;
end $$;

create function app_private.rebalance_if_tight() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- O proprio rebalanceamento dispara este trigger.
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if exists (
    select 1 from public.tasks t
     where t.project_id = new.project_id and t.state_id = new.state_id
       and t.archived_at is null and t.id <> new.id
       and t.sort_order > new.sort_order - 1e-6
       and t.sort_order < new.sort_order + 1e-6
  ) then
    perform app_private.rebalance_column(new.project_id, new.state_id);
  end if;
  return null;
end $$;
create trigger tasks_rebalance_column after insert or update of sort_order, state_id on public.tasks
  for each row when (new.archived_at is null)
  execute function app_private.rebalance_if_tight();

-- ---------------------------------------------------------------------------
-- 7. Realtime. O evento so chega a quem passa pela policy de select de tasks.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.tasks;

-- ---------------------------------------------------------------------------
-- 8. Privilegios. O "alter default privileges in schema" da 0004 nao tira o
--    execute de public: o padrao global do Postgres vale mesmo assim. Toda funcao
--    nova de app_private precisa deste revoke.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.task_completed_at(),
  app_private.state_group_sync_completed(),
  app_private.state_single_default(),
  app_private.guard_task_depth(),
  app_private.touch_task(),
  app_private.unassign_on_project_exit(),
  app_private.rebalance_column(uuid, uuid),
  app_private.rebalance_if_tight()
from public, anon, authenticated;

-- Chave estrangeira sem indice: apagar label varreria task_labels.
create index task_labels_label_id_idx on public.task_labels (label_id);
