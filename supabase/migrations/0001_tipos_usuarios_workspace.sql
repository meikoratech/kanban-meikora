create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create schema if not exists app_private;   -- helpers que nao sao expostos na API

create type public.workspace_role as enum ('owner','admin','member');
create type public.project_role   as enum ('admin','member','viewer');
create type public.state_group    as enum ('backlog','unstarted','started','completed','cancelled');
create type public.task_priority  as enum ('none','low','medium','high','urgent');
create type public.email_status   as enum ('pending','sending','sent','failed','skipped');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role public.workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index on public.workspace_members (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email)),  -- o Auth guarda o e-mail em minusculas
  role public.workspace_role not null default 'member',
  project_ids uuid[] not null default '{}',      -- projetos em que entra ao aceitar
  invited_by uuid references public.profiles(id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);
create index on public.invitations (email) where accepted_at is null;

-- Toda tabela nasce com RLS. Sem policy, fica fechada; as policies estao na 0004.
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.invitations enable row level security;
