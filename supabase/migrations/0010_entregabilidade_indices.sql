-- Fase 8: eventos de entregabilidade do MillionSend (bounce, reclamacao, falha e supressao)
-- os indices de chave estrangeira que o advisor de desempenho apontou e o MFA opcional.

-- ---------------------------------------------------------------------------
-- 1. Eventos do webhook. So o Worker grava, com a service role.
-- ---------------------------------------------------------------------------

create table public.email_events (
  id uuid primary key default gen_random_uuid(),
  -- `webhook-id` da entrega: o MillionSend entrega pelo menos uma vez, e o repetido e ignorado.
  webhook_id text not null unique,
  type text not null check (type in ('email.bounced', 'email.complained', 'email.failed', 'email.suppressed')),
  provider_id text,
  -- Preenchido pelo trigger a partir de `provider_id`. E-mails do Auth (convite e senha)
  -- nao passam pela fila e ficam sem.
  outbox_id uuid references public.email_outbox(id) on delete cascade,
  to_email text not null,
  detail text,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.email_events enable row level security;
create index email_events_outbox_idx on public.email_events (outbox_id);
create index email_events_created_idx on public.email_events (created_at desc);
create index email_outbox_provider_idx on public.email_outbox (provider_id) where provider_id is not null;

create function app_private.email_event_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.outbox_id := null;
  if new.provider_id is not null then
    select o.id into new.outbox_id from public.email_outbox o where o.provider_id = new.provider_id limit 1;
  end if;
  new.to_email := lower(new.to_email);
  return new;
end $$;

create trigger email_events_link before insert on public.email_events
  for each row execute function app_private.email_event_link();

-- Quem le: o evento de um e-mail da fila segue a policy da fila (a propria pessoa, ou
-- dono e admin do workspace). Sem linha na fila (Auth), so dono e admin.
create function app_private.can_read_email_event(outbox uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when outbox is null then exists (
      select 1 from public.workspace_members m
       where m.user_id = (select auth.uid()) and m.role in ('owner', 'admin'))
    else exists (
      select 1 from public.email_outbox o
       where o.id = outbox and app_private.can_read_email_of(o.user_id))
  end;
$$;

grant select on public.email_events to authenticated;
create policy email_events_select on public.email_events for select to authenticated
  using (app_private.can_read_email_event(outbox_id));

-- ---------------------------------------------------------------------------
-- 2. Indices de chave estrangeira (advisor `unindexed_foreign_keys`). Sem eles,
-- apagar uma pessoa ou um estado varre a tabela inteira.
-- ---------------------------------------------------------------------------

create index invitations_invited_by_idx on public.invitations (invited_by);
create index projects_created_by_idx on public.projects (created_by);
create index projects_lead_id_idx on public.projects (lead_id);
create index saved_views_owner_id_idx on public.saved_views (owner_id);
create index saved_views_project_id_idx on public.saved_views (project_id);
create index task_activity_actor_id_idx on public.task_activity (actor_id);
create index task_assignees_assigned_by_idx on public.task_assignees (assigned_by);
create index task_attachments_uploaded_by_idx on public.task_attachments (uploaded_by);
create index task_comments_author_id_idx on public.task_comments (author_id);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_state_id_idx on public.tasks (state_id);

-- ---------------------------------------------------------------------------
-- 3. MFA TOTP opcional. Quem verificou um fator so le e escreve com sessao aal2:
-- a senha sozinha nao abre os dados, nem pela API direto.
--
-- Token do OAuth (MCP) sempre nasce `aal1`, e o Auth aprova a autorizacao mesmo com
-- sessao aal1. Por isso o token so passa se o cliente foi aprovado pela tela de
-- consentimento do app, que exige aal2 e grava o par em `oauth_mfa_clients`.
-- ---------------------------------------------------------------------------

create table public.oauth_mfa_clients (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  client_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.oauth_mfa_clients enable row level security;
grant select, insert on public.oauth_mfa_clients to authenticated;
create policy oauth_mfa_clients_select on public.oauth_mfa_clients for select to authenticated
  using (user_id = (select auth.uid()));
create policy oauth_mfa_clients_insert on public.oauth_mfa_clients for insert to authenticated
  with check (user_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2');

create function app_private.mfa_satisfied() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                      where f.user_id = (select auth.uid()) and f.status = 'verified')
      or exists (select 1 from public.oauth_mfa_clients c
                  where c.user_id = (select auth.uid()) and c.client_id = auth.jwt() ->> 'client_id');
$$;

do $$
declare
  tabela text;
begin
  for tabela in select tablename from pg_tables where schemaname = 'public' loop
    execute format(
      'create policy mfa_required on public.%I as restrictive for all to authenticated '
      'using ((select app_private.mfa_satisfied())) with check ((select app_private.mfa_satisfied()))',
      tabela);
  end loop;
end $$;

create policy attachments_mfa_required on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'attachments' or (select app_private.mfa_satisfied()))
  with check (bucket_id <> 'attachments' or (select app_private.mfa_satisfied()));

-- ---------------------------------------------------------------------------
-- 4. Privilegios. So a funcao da policy e executavel por authenticated.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.email_event_link(),
  app_private.can_read_email_event(uuid),
  app_private.mfa_satisfied()
from public, anon, authenticated;
grant execute on function
  app_private.can_read_email_event(uuid),
  app_private.mfa_satisfied()
to authenticated;
