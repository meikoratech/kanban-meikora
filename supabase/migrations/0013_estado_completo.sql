-- Etapa "Completo" (KM-8): grupo started, entre "Em revisão" e "Concluída".
-- Por ser started, a coluna fica aberta no board (so completed e cancelled
-- nascem recolhidas) e mover para ela nao manda e-mail de etapa (started para
-- started, igual a Em andamento -> Em revisão).
--
-- Estados sao dados por projeto (public.states). Esta migration:
--   1. muda o padrao de projeto novo (seed_project_defaults) para 7 estados;
--   2. cria "Completo" nos projetos que ja existem, logo antes do primeiro
--      estado fechado (grupo completed ou cancelled). Projeto que ja tem um
--      estado "Completo" fica como esta. Nenhuma task muda de estado.

-- ---------------------------------------------------------------------------
-- 1. Padrao de projeto novo
-- ---------------------------------------------------------------------------

create or replace function app_private.seed_project_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.states (project_id, name, "group", color, sort_order, is_default) values
    (new.id, 'Backlog',      'backlog',   '#9ca3af', 1, false),
    (new.id, 'A fazer',      'unstarted', '#3b82f6', 2, true),
    (new.id, 'Em andamento', 'started',   '#f59e0b', 3, false),
    (new.id, 'Em revisão',   'started',   '#8b5cf6', 4, false),
    (new.id, 'Completo',     'started',   '#14b8a6', 5, false),
    (new.id, 'Concluída',    'completed', '#10b981', 6, false),
    (new.id, 'Cancelada',    'cancelled', '#ef4444', 7, false);
  if new.created_by is not null then
    insert into public.project_members (project_id, user_id, role)
    values (new.id, new.created_by, 'admin') on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function app_private.seed_project_defaults() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Projetos que ja existem (arquivados tambem, para voltarem iguais)
--
-- Posicao: meio caminho entre o primeiro estado fechado (completed ou
-- cancelled) e o estado anterior a ele (no padrao, 4.5 entre Em revisão = 4 e
-- Concluída = 5). Sem anterior, uma unidade antes. Projeto sem estado fechado
-- recebe no fim.
-- sort_order e double precision e mover estado troca valores, entao a fracao
-- nao atrapalha.
-- ---------------------------------------------------------------------------

insert into public.states (project_id, name, "group", color, sort_order, is_default)
select p.id,
       'Completo',
       'started',
       '#14b8a6',
       case
         when ancora.sort_order is null then
           coalesce((select max(s.sort_order) from public.states s where s.project_id = p.id), 0) + 1
         else
           coalesce(
             (ancora.sort_order + (select max(s.sort_order) from public.states s
                                    where s.project_id = p.id and s.sort_order < ancora.sort_order)) / 2,
             ancora.sort_order - 1)
       end,
       false
  from public.projects p
  left join lateral (
    select s.sort_order from public.states s
     where s.project_id = p.id and s."group" in ('completed', 'cancelled')
     order by s.sort_order
     limit 1
  ) ancora on true
 where not exists (select 1 from public.states s where s.project_id = p.id and s.name = 'Completo')
on conflict (project_id, name) do nothing;
