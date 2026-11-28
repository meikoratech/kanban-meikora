-- Triggers da fase 1, funcoes auxiliares de acesso e policies de todas as tabelas.
-- Atividade, notificacoes e snapshot de paginas entram nas fases 5, 6 e 7.

-- ---------------------------------------------------------------------------
-- 1. Funcoes de acesso. Sao security definer para evitar recursao entre policies.
-- ---------------------------------------------------------------------------

create function app_private.is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()));
$$;

create function app_private.is_workspace_admin(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
      and m.role in ('owner','admin'));
$$;

create function app_private.is_workspace_owner(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
      and m.role = 'owner');
$$;

create function app_private.shares_workspace_with(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.workspace_members mine
      join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
     where mine.user_id = (select auth.uid()) and theirs.user_id = other);
$$;

-- Papel efetivo de uma pessoa no projeto. Difere do plano em dois pontos:
-- admin do workspace e sempre 'admin', mesmo com outra linha em project_members,
-- e quem saiu do workspace perde o acesso mesmo que reste uma linha no projeto.
create function app_private.project_role_for(p uuid, u uuid) returns public.project_role
language sql stable security definer set search_path = '' as $$
  select case
           when wm.role in ('owner','admin') then 'admin'::public.project_role
           else (select pm.role from public.project_members pm
                  where pm.project_id = p and pm.user_id = u)
         end
    from public.projects pr
    join public.workspace_members wm
      on wm.workspace_id = pr.workspace_id and wm.user_id = u
   where pr.id = p;
$$;

create function app_private.project_role_of(p uuid) returns public.project_role
language sql stable security definer set search_path = '' as $$
  select app_private.project_role_for(p, (select auth.uid()));
$$;

create function app_private.can_read_project(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.project_role_of(p) is not null;
$$;

create function app_private.can_write_project(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.project_role_of(p) in ('admin','member'), false);
$$;

create function app_private.is_project_admin(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.project_role_of(p) = 'admin', false);
$$;

create function app_private.can_read_task(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app_private.can_read_project(x.project_id)
                     from public.tasks x where x.id = t), false);
$$;

create function app_private.can_write_task(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app_private.can_write_project(x.project_id)
                     from public.tasks x where x.id = t), false);
$$;

create function app_private.can_read_page(pg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app_private.can_read_project(x.project_id)
                     from public.pages x where x.id = pg), false);
$$;

-- O responsavel precisa ter acesso ao projeto da task.
create function app_private.can_be_assigned(t uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app_private.project_role_for(x.project_id, u) is not null
                     from public.tasks x where x.id = t), false);
$$;

-- A label precisa ser do mesmo projeto da task.
create function app_private.label_matches_task(l uuid, t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.labels lb
      join public.tasks tk on tk.project_id = lb.project_id
     where lb.id = l and tk.id = t);
$$;

-- So entra no projeto quem ja esta no workspace dele.
create function app_private.can_join_project(p uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.projects pr
      join public.workspace_members wm on wm.workspace_id = pr.workspace_id
     where pr.id = p and wm.user_id = u);
$$;

-- ---------------------------------------------------------------------------
-- 2. Numeracao e padroes do projeto (secao 4 do plano)
-- ---------------------------------------------------------------------------

-- O UPDATE trava a linha do projeto e serializa a contagem.
create function app_private.assign_task_sequence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.projects set task_counter = task_counter + 1
   where id = new.project_id
   returning task_counter into new.sequence_id;
  return new;
end $$;
create trigger tasks_assign_sequence before insert on public.tasks
  for each row execute function app_private.assign_task_sequence();

create function app_private.seed_project_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.states (project_id, name, "group", color, sort_order, is_default) values
    (new.id, 'Backlog',      'backlog',   '#9ca3af', 1, false),
    (new.id, 'A fazer',      'unstarted', '#3b82f6', 2, true),
    (new.id, 'Em andamento', 'started',   '#f59e0b', 3, false),
    (new.id, 'Em revisão',   'started',   '#8b5cf6', 4, false),
    (new.id, 'Concluída',    'completed', '#10b981', 5, false),
    (new.id, 'Cancelada',    'cancelled', '#ef4444', 6, false);
  if new.created_by is not null then
    insert into public.project_members (project_id, user_id, role)
    values (new.id, new.created_by, 'admin') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger projects_seed after insert on public.projects
  for each row execute function app_private.seed_project_defaults();

create function app_private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger projects_set_updated_at before update on public.projects
  for each row execute function app_private.set_updated_at();
create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function app_private.set_updated_at();
create trigger pages_set_updated_at before update on public.pages
  for each row execute function app_private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Integridade entre projetos: a chave estrangeira sozinha aceitaria um
--    estado ou uma task-mae de outro projeto.
-- ---------------------------------------------------------------------------

create function app_private.guard_task_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.states s
                  where s.id = new.state_id and s.project_id = new.project_id) then
    raise exception 'O estado não pertence ao projeto da task' using errcode = '23514';
  end if;
  if new.parent_id is not null and not exists (
       select 1 from public.tasks t
        where t.id = new.parent_id and t.project_id = new.project_id and t.id <> new.id) then
    raise exception 'A task-mãe não pertence ao projeto da task' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger tasks_guard_refs before insert or update of state_id, parent_id on public.tasks
  for each row execute function app_private.guard_task_refs();

create function app_private.guard_page_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
       select 1 from public.pages p
        where p.id = new.parent_id and p.project_id = new.project_id and p.id <> new.id) then
    raise exception 'A página-mãe não pertence ao projeto' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger pages_guard_parent before insert or update of parent_id on public.pages
  for each row execute function app_private.guard_page_parent();

-- ---------------------------------------------------------------------------
-- 4. Usuarios e convites
-- ---------------------------------------------------------------------------

-- Consome os convites validos do e-mail. O projeto precisa ser do workspace do
-- convite: sem esse filtro, um admin poderia colocar alguem em projeto alheio.
create function app_private.consume_invitations(p_user uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations%rowtype;
begin
  for inv in
    select * from public.invitations i
     where i.email = lower(p_email) and i.accepted_at is null and i.expires_at > now()
     for update
  loop
    -- Nao rebaixa nem promove quem ja e membro.
    insert into public.workspace_members (workspace_id, user_id, role)
    values (inv.workspace_id, p_user, inv.role)
    on conflict do nothing;

    insert into public.project_members (project_id, user_id)
    select pr.id, p_user
      from public.projects pr
     where pr.id = any (inv.project_ids) and pr.workspace_id = inv.workspace_id
    on conflict do nothing;

    update public.invitations set accepted_at = now() where id = inv.id;
  end loop;
end $$;

create function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  if new.email is not null then
    perform app_private.consume_invitations(new.id, new.email);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- O Auth so devolve e-mail como ja existente depois de criar o usuario: o convite
-- para quem ja tem conta e consumido aqui, porque handle_new_user nao roda de novo.
create function app_private.consume_invitation_for_existing_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  existing uuid;
begin
  select u.id into existing from auth.users u where lower(u.email) = new.email;
  if existing is not null then
    perform app_private.consume_invitations(existing, new.email);
  end if;
  return null;
end $$;
create trigger invitations_consume after insert or update on public.invitations
  for each row when (new.accepted_at is null)
  execute function app_private.consume_invitation_for_existing_user();

create function app_private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return null;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function app_private.sync_profile_email();

-- Quem ja existia antes desta migration (o Auth esteve no ar na fase 0).
insert into public.profiles (id, email, full_name)
select u.id, coalesce(u.email, ''), u.raw_user_meta_data ->> 'full_name' from auth.users u
on conflict (id) do nothing;
insert into public.notification_preferences (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

-- Sair do workspace tira a pessoa dos projetos dele.
create function app_private.remove_from_workspace_projects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.project_members pm
   using public.projects pr
   where pm.project_id = pr.id
     and pr.workspace_id = old.workspace_id
     and pm.user_id = old.user_id;
  return null;
end $$;
create trigger workspace_members_remove_from_projects after delete on public.workspace_members
  for each row execute function app_private.remove_from_workspace_projects();

-- O workspace nunca fica sem dono, salvo quando ele proprio esta sendo apagado.
create function app_private.guard_last_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.workspaces w where w.id = old.workspace_id)
     and not exists (select 1 from public.workspace_members m
                      where m.workspace_id = old.workspace_id and m.role = 'owner') then
    raise exception 'O workspace precisa de pelo menos um dono' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger workspace_members_guard_last_owner after update of role or delete on public.workspace_members
  for each row when (old.role = 'owner')
  execute function app_private.guard_last_owner();

-- ---------------------------------------------------------------------------
-- 5. Privilegios. As funcoes ficam fora da API; so as usadas em policies podem
--    ser executadas por authenticated. Escrita e por coluna onde importa: sem
--    isso, a policy de update deixaria mudar profiles.email, projects.task_counter,
--    tasks.project_id, comments.author_id e similares.
-- ---------------------------------------------------------------------------

revoke all on all functions in schema app_private from public, anon, authenticated;
alter default privileges in schema app_private revoke execute on functions from public;
grant usage on schema app_private to authenticated;
grant execute on function
  app_private.is_workspace_member(uuid),
  app_private.is_workspace_admin(uuid),
  app_private.is_workspace_owner(uuid),
  app_private.shares_workspace_with(uuid),
  app_private.project_role_for(uuid, uuid),
  app_private.project_role_of(uuid),
  app_private.can_read_project(uuid),
  app_private.can_write_project(uuid),
  app_private.is_project_admin(uuid),
  app_private.can_read_task(uuid),
  app_private.can_write_task(uuid),
  app_private.can_read_page(uuid),
  app_private.can_be_assigned(uuid, uuid),
  app_private.label_matches_task(uuid, uuid),
  app_private.can_join_project(uuid, uuid)
to authenticated;

revoke all on all tables in schema public from anon, authenticated;
-- Tabela nova nasce sem privilegio nenhum: quem cria declara o que precisa.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant select on
  public.profiles, public.workspaces, public.workspace_members, public.invitations,
  public.projects, public.project_members, public.states, public.labels,
  public.tasks, public.task_assignees, public.task_labels, public.task_comments,
  public.task_activity, public.task_attachments, public.pages, public.page_versions,
  public.saved_views, public.notifications, public.notification_preferences
to authenticated;

grant update (full_name, avatar_url) on public.profiles to authenticated;
grant update (name, slug) on public.workspaces to authenticated;
grant insert, delete, update (role) on public.workspace_members to authenticated;
grant insert, update, delete on public.invitations to authenticated;
grant insert, delete,
  update (name, identifier, description, color, lead_id, archived_at)
  on public.projects to authenticated;
grant insert, delete, update (role) on public.project_members to authenticated;
grant insert, delete,
  update (name, "group", color, sort_order, is_default)
  on public.states to authenticated;
grant insert, delete, update (name, color) on public.labels to authenticated;
grant insert, delete,
  update (parent_id, title, description_md, state_id, priority, start_date, due_date, sort_order, archived_at)
  on public.tasks to authenticated;
grant insert, delete on public.task_assignees, public.task_labels to authenticated;
grant insert, delete, update (body_md, edited_at) on public.task_comments to authenticated;
grant insert, delete on public.task_attachments to authenticated;
grant insert, delete,
  update (parent_id, title, content_md, sort_order, updated_by, archived_at)
  on public.pages to authenticated;
grant insert, delete,
  update (project_id, name, filters, display, is_shared)
  on public.saved_views to authenticated;
grant delete, update (read_at) on public.notifications to authenticated;
grant update (email_assigned, email_commented, email_mentioned, email_state_changed,
              email_due_reminders, daily_digest)
  on public.notification_preferences to authenticated;
-- task_activity e page_versions: leitura apenas, so triggers gravam.
-- email_outbox: nada, so a service role.

-- ---------------------------------------------------------------------------
-- 6. Policies (matriz da secao 5)
-- ---------------------------------------------------------------------------

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or app_private.shares_workspace_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- workspaces
create policy workspaces_select on public.workspaces for select to authenticated
  using (app_private.is_workspace_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (app_private.is_workspace_admin(id))
  with check (app_private.is_workspace_admin(id));

-- workspace_members: mudar papel e mexer em admin ou dono e so do dono.
create policy workspace_members_select on public.workspace_members for select to authenticated
  using (app_private.is_workspace_member(workspace_id));
create policy workspace_members_insert on public.workspace_members for insert to authenticated
  with check (app_private.is_workspace_owner(workspace_id)
              or (app_private.is_workspace_admin(workspace_id) and role = 'member'));
create policy workspace_members_update on public.workspace_members for update to authenticated
  using (app_private.is_workspace_owner(workspace_id))
  with check (app_private.is_workspace_owner(workspace_id));
create policy workspace_members_delete on public.workspace_members for delete to authenticated
  using (app_private.is_workspace_owner(workspace_id)
         or (app_private.is_workspace_admin(workspace_id) and role = 'member'));

-- invitations: admin convida, mas so o dono convida outro dono.
create policy invitations_select on public.invitations for select to authenticated
  using (app_private.is_workspace_admin(workspace_id));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (app_private.is_workspace_admin(workspace_id)
              and invited_by = (select auth.uid())
              and (role <> 'owner' or app_private.is_workspace_owner(workspace_id)));
create policy invitations_update on public.invitations for update to authenticated
  using (app_private.is_workspace_admin(workspace_id)
         and (role <> 'owner' or app_private.is_workspace_owner(workspace_id)))
  with check (app_private.is_workspace_admin(workspace_id)
              and invited_by = (select auth.uid())
              and (role <> 'owner' or app_private.is_workspace_owner(workspace_id)));
create policy invitations_delete on public.invitations for delete to authenticated
  using (app_private.is_workspace_admin(workspace_id)
         and (role <> 'owner' or app_private.is_workspace_owner(workspace_id)));

-- projects
create policy projects_select on public.projects for select to authenticated
  using (app_private.can_read_project(id));
create policy projects_insert on public.projects for insert to authenticated
  with check (app_private.is_workspace_admin(workspace_id)
              and created_by = (select auth.uid()));
create policy projects_update on public.projects for update to authenticated
  using (app_private.is_project_admin(id))
  with check (app_private.is_project_admin(id));
create policy projects_delete on public.projects for delete to authenticated
  using (app_private.is_workspace_owner(workspace_id));

-- project_members
create policy project_members_select on public.project_members for select to authenticated
  using (app_private.can_read_project(project_id));
create policy project_members_insert on public.project_members for insert to authenticated
  with check (app_private.is_project_admin(project_id)
              and app_private.can_join_project(project_id, user_id));
create policy project_members_update on public.project_members for update to authenticated
  using (app_private.is_project_admin(project_id))
  with check (app_private.is_project_admin(project_id));
create policy project_members_delete on public.project_members for delete to authenticated
  using (app_private.is_project_admin(project_id));

-- states
create policy states_select on public.states for select to authenticated
  using (app_private.can_read_project(project_id));
create policy states_insert on public.states for insert to authenticated
  with check (app_private.is_project_admin(project_id));
create policy states_update on public.states for update to authenticated
  using (app_private.is_project_admin(project_id))
  with check (app_private.is_project_admin(project_id));
create policy states_delete on public.states for delete to authenticated
  using (app_private.is_project_admin(project_id));

-- labels
create policy labels_select on public.labels for select to authenticated
  using (app_private.can_read_project(project_id));
create policy labels_insert on public.labels for insert to authenticated
  with check (app_private.is_project_admin(project_id));
create policy labels_update on public.labels for update to authenticated
  using (app_private.is_project_admin(project_id))
  with check (app_private.is_project_admin(project_id));
create policy labels_delete on public.labels for delete to authenticated
  using (app_private.is_project_admin(project_id));

-- tasks
create policy tasks_select on public.tasks for select to authenticated
  using (app_private.can_read_project(project_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (app_private.can_write_project(project_id)
              and created_by = (select auth.uid()));
create policy tasks_update on public.tasks for update to authenticated
  using (app_private.can_write_project(project_id))
  with check (app_private.can_write_project(project_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (app_private.is_project_admin(project_id));

-- task_assignees
create policy task_assignees_select on public.task_assignees for select to authenticated
  using (app_private.can_read_task(task_id));
create policy task_assignees_insert on public.task_assignees for insert to authenticated
  with check (app_private.can_write_task(task_id)
              and app_private.can_be_assigned(task_id, user_id)
              and assigned_by = (select auth.uid()));
create policy task_assignees_delete on public.task_assignees for delete to authenticated
  using (app_private.can_write_task(task_id));

-- task_labels
create policy task_labels_select on public.task_labels for select to authenticated
  using (app_private.can_read_task(task_id));
create policy task_labels_insert on public.task_labels for insert to authenticated
  with check (app_private.can_write_task(task_id)
              and app_private.label_matches_task(label_id, task_id));
create policy task_labels_delete on public.task_labels for delete to authenticated
  using (app_private.can_write_task(task_id));

-- task_comments
create policy task_comments_select on public.task_comments for select to authenticated
  using (app_private.can_read_task(task_id));
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (app_private.can_write_task(task_id)
              and author_id = (select auth.uid()));
create policy task_comments_update on public.task_comments for update to authenticated
  using (author_id = (select auth.uid()) and app_private.can_write_task(task_id))
  with check (author_id = (select auth.uid()) and app_private.can_write_task(task_id));
create policy task_comments_delete on public.task_comments for delete to authenticated
  using (author_id = (select auth.uid()) and app_private.can_write_task(task_id));

-- task_activity
create policy task_activity_select on public.task_activity for select to authenticated
  using (app_private.can_read_task(task_id));

-- task_attachments
create policy task_attachments_select on public.task_attachments for select to authenticated
  using (app_private.can_read_task(task_id));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (app_private.can_write_task(task_id)
              and uploaded_by = (select auth.uid()));
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (app_private.can_write_task(task_id));

-- pages
create policy pages_select on public.pages for select to authenticated
  using (app_private.can_read_project(project_id));
create policy pages_insert on public.pages for insert to authenticated
  with check (app_private.can_write_project(project_id)
              and created_by = (select auth.uid()));
create policy pages_update on public.pages for update to authenticated
  using (app_private.can_write_project(project_id))
  with check (app_private.can_write_project(project_id));
create policy pages_delete on public.pages for delete to authenticated
  using (app_private.is_project_admin(project_id));

-- page_versions
create policy page_versions_select on public.page_versions for select to authenticated
  using (app_private.can_read_page(page_id));

-- saved_views
create policy saved_views_select on public.saved_views for select to authenticated
  using (owner_id = (select auth.uid())
         or (is_shared and project_id is not null and app_private.can_read_project(project_id)));
create policy saved_views_insert on public.saved_views for insert to authenticated
  with check (owner_id = (select auth.uid())
              and (project_id is null or app_private.can_read_project(project_id)));
create policy saved_views_update on public.saved_views for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
              and (project_id is null or app_private.can_read_project(project_id)));
create policy saved_views_delete on public.saved_views for delete to authenticated
  using (owner_id = (select auth.uid()));

-- notifications: quem cria sao os triggers.
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- notification_preferences: a linha nasce em handle_new_user.
create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_preferences_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- email_outbox: RLS ligada e sem policy, de proposito.
