create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body_md text not null check (char_length(body_md) > 0),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index on public.task_comments (task_id, created_at);

create table public.task_activity (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  source text not null default 'web',     -- 'web' | 'mcp' | 'system'
  verb text not null,                     -- created | updated | assigned | commented ...
  field text,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index on public.task_activity (task_id, created_at desc);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  storage_path text not null unique,      -- bucket privado 'attachments'
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.pages (               -- documentacao do projeto
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  parent_id uuid references public.pages(id) on delete cascade,
  title text not null default 'Sem título',
  content_md text not null default '',
  sort_order double precision not null default 0,
  version integer not null default 1,     -- controle otimista: UPDATE ... WHERE version = :lida
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.pages (project_id, parent_id, sort_order);

create table public.page_versions (       -- historico simples (snapshot a cada 10 min de edicao)
  id bigint generated always as identity primary key,
  page_id uuid not null references public.pages(id) on delete cascade,
  version integer not null,
  title text not null,
  content_md text not null,
  saved_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,   -- null = visao da equipe
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}',    -- {assignees:[], states:[], priority:[], labels:[], due:{}, q:''}
  display jsonb not null default '{}',    -- {layout:'board', groupBy:'assignee', orderBy:'manual'}
  is_shared boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  type text not null,                     -- assigned | commented | mentioned | state_changed | due_soon | overdue
  actor_id uuid references public.profiles(id),
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, read_at, created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email_assigned boolean not null default true,
  email_commented boolean not null default true,
  email_mentioned boolean not null default true,
  email_state_changed boolean not null default false,
  email_due_reminders boolean not null default true,
  daily_digest boolean not null default false
);

-- RLS ligada e SEM policies: so a service role (servidor) enxerga a fila
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  to_email text not null,
  template text not null,
  payload jsonb not null,
  dedupe_key text unique,                 -- evita e-mail duplicado (ex.: 'due:<task>:<data>')
  status public.email_status not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on public.email_outbox (status, next_attempt_at);

-- Toda tabela nasce com RLS. Sem policy, fica fechada; as policies estao na 0004.
alter table public.task_comments enable row level security;
alter table public.task_activity enable row level security;
alter table public.task_attachments enable row level security;
alter table public.pages enable row level security;
alter table public.page_versions enable row level security;
alter table public.saved_views enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.email_outbox enable row level security;
