-- Logo do projeto: aparece no lugar da bolinha de cor (barra lateral, topo do
-- projeto, tela Projetos e nas tasks). Projeto sem logo continua com a cor.
--
-- O arquivo fica em project-logos/<project_id>/<nome-aleatorio>. O bucket e
-- publico para leitura (a logo aparece em <img> sem URL assinada); enviar, trocar
-- e apagar segue quem administra o projeto. Nada existente muda: a coluna nasce
-- vazia em todos os projetos.

-- ---------------------------------------------------------------------------
-- 1. Bucket. So imagens raster: SVG servido do Storage poderia carregar script.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-logos', 'project-logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Projeto da pasta, ou null quando o caminho nao segue o formato <uuid>/<nome>.
-- Nunca da erro de conversao, para a policy recusar em vez de quebrar.
create function app_private.logo_project(path text) returns uuid
language sql immutable set search_path = '' as $$
  select case
           when split_part(path, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and split_part(path, '/', 2) <> '' and split_part(path, '/', 3) = ''
           then split_part(path, '/', 1)::uuid
         end;
$$;

create policy logos_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'project-logos'
         and app_private.can_read_project(app_private.logo_project(name)));
create policy logos_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-logos'
              and app_private.is_project_admin(app_private.logo_project(name)));
create policy logos_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-logos'
         and app_private.is_project_admin(app_private.logo_project(name)));

create policy logos_mfa_required on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'project-logos' or (select app_private.mfa_satisfied()))
  with check (bucket_id <> 'project-logos' or (select app_private.mfa_satisfied()));

-- ---------------------------------------------------------------------------
-- 2. Coluna. So aceita arquivo que ja esta na pasta do proprio projeto.
-- ---------------------------------------------------------------------------

alter table public.projects add column logo_path text;
alter table public.projects add constraint projects_logo_path_check
  check (logo_path is null or app_private.logo_project(logo_path) = id);

create function app_private.project_logo_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.logo_path is not null and new.logo_path is distinct from old.logo_path
     and not exists (select 1 from storage.objects o
                      where o.bucket_id = 'project-logos' and o.name = new.logo_path) then
    raise exception 'A logo não foi enviada' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger projects_logo_check before update of logo_path on public.projects
  for each row execute function app_private.project_logo_check();

-- Quem edita o projeto (policy projects_update: admin do projeto) troca a logo.
grant update (logo_path) on public.projects to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Privilegios. So a funcao usada nas policies e executavel por authenticated.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.logo_project(text),
  app_private.project_logo_check()
from public, anon, authenticated;
grant execute on function app_private.logo_project(text) to authenticated;
