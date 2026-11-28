create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  identifier text not null check (identifier ~ '^[A-Z][A-Z0-9]{1,9}$'),   -- WEB, OKN, SITE2
  description text,
  color text,
  lead_id uuid references public.profiles(id),
  task_counter integer not null default 0,        -- gera o numero WEB-12
  archived_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, identifier)
);

create table public.project_members (
  project_id uuid references public.projects(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role public.project_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index on public.project_members (user_id);

create table public.states (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  "group" public.state_group not null,
  color text,
  sort_order double precision not null default 0,
  is_default boolean not null default false,
  unique (project_id, name)
);

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  color text,
  unique (project_id, name)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  sequence_id integer not null,
  parent_id uuid references public.tasks(id) on delete set null,   -- sub-tasks
  title text not null check (char_length(title) between 1 and 300),
  description_md text not null default '',
  state_id uuid not null references public.states(id),
  priority public.task_priority not null default 'none',
  start_date date,
  due_date date,
  sort_order double precision not null default 65535,
  created_by uuid references public.profiles(id),
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(description_md,''))
  ) stored,
  unique (project_id, sequence_id)
);
create index tasks_board_idx   on public.tasks (project_id, state_id, sort_order) where archived_at is null;
create index tasks_due_idx     on public.tasks (due_date) where archived_at is null and completed_at is null;
create index tasks_parent_idx  on public.tasks (parent_id);
create index tasks_search_idx  on public.tasks using gin (search);

create table public.task_assignees (
  task_id uuid references public.tasks(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index on public.task_assignees (user_id);   -- 'minhas tasks' e filtro por pessoa

create table public.task_labels (
  task_id uuid references public.tasks(id) on delete cascade,
  label_id uuid references public.labels(id) on delete cascade,
  primary key (task_id, label_id)
);

-- Toda tabela nasce com RLS. Sem policy, fica fechada; as policies estao na 0004.
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.states enable row level security;
alter table public.labels enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.task_labels enable row level security;
