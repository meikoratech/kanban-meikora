-- Dados de desenvolvimento (so local: `supabase db reset`). Nunca aplicar em producao.
-- Senha de todos: senha-local-123
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('senha-local-123', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.nome),
       now(), now(), '', '', '', ''
  from (values
    ('00000000-0000-4000-a000-000000000001'::uuid, 'dono@kanban.test', 'Dona Local'),
    ('00000000-0000-4000-a000-000000000002'::uuid, 'membro@kanban.test', 'Membro Local'),
    ('00000000-0000-4000-a000-000000000003'::uuid, 'fora@kanban.test', 'Fora do Projeto')
  ) as u(id, email, nome);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
  from auth.users u;

insert into public.workspaces (id, name, slug)
values ('00000000-0000-4000-b000-000000000001', 'Meikora', 'meikora');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000001', 'owner'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000002', 'member'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000003', 'member');

insert into public.projects (id, workspace_id, name, identifier, created_by)
values ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-b000-000000000001',
        'Site', 'WEB', '00000000-0000-4000-a000-000000000001');

insert into public.project_members (project_id, user_id, role)
values ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-a000-000000000002', 'member');

-- Fase 6: o banco chama o Worker local (npm run dev ou cf:preview, porta 3000).
-- O segredo e o mesmo EMAIL_WEBHOOK_SECRET do .env.local e do .dev.vars.
select vault.create_secret('http://host.docker.internal:3000/api/internal/send-email', 'email_worker_url');
select vault.create_secret('segredo-local-do-worker-de-email', 'email_webhook_secret');
