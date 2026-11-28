-- Fase 7: docs do projeto. Versao e historico das paginas por trigger (valem igual
-- na web e no MCP), arvore sem ciclos, arquivar em cascata, pagina "Visao geral"
-- em todo projeto novo e Realtime das paginas.
--
-- page_versions continua so leitura para a API: o snapshot nasce aqui. Paginas nao
-- geram notificacao nem e-mail.

-- ---------------------------------------------------------------------------
-- 1. Canal de quem salvou (web ou mcp), como na atividade das tasks. O grant de
--    insert e da tabela inteira, entao o trigger sempre sobrescreve o valor enviado.
-- ---------------------------------------------------------------------------

alter table public.pages add column updated_source text
  check (updated_source in ('web', 'mcp', 'system'));
alter table public.page_versions add column source text
  check (source in ('web', 'mcp', 'system'));

-- Como nas tasks: quem cria vem do token, sem o servico precisar ler a sessao.
alter table public.pages alter column created_by set default auth.uid();

create index page_versions_page_idx on public.page_versions (page_id, created_at desc);
-- Chaves estrangeiras sem indice: apagar a pessoa varreria a tabela.
create index pages_created_by_idx on public.pages (created_by);
create index pages_updated_by_idx on public.pages (updated_by);
create index page_versions_saved_by_idx on public.page_versions (saved_by);
create index pages_parent_idx on public.pages (parent_id);

-- ---------------------------------------------------------------------------
-- 2. Versao e historico.
--
--    `version` sobe a cada mudanca de titulo ou texto. Mover e arquivar nao mudam a
--    versao, para nao gerar conflito falso em quem esta editando. Quem salvou e o
--    canal vem do token.
--
--    O historico guarda o estado ANTERIOR quando ele seria perdido:
--      - o ultimo snapshot tem mais de 10 minutos (edicao continua da mesma pessoa);
--      - outra pessoa (ou outro canal) tinha salvo o estado anterior;
--      - quem salva e o Claude (defesa contra prompt injection: toda escrita do MCP
--        pode ser desfeita);
--      - o texto novo e igual a um snapshot (restauracao: restaurar tambem se desfaz).
--    Texto vazio nao vira snapshot, e o mesmo estado nao entra duas vezes.
-- ---------------------------------------------------------------------------

create function app_private.page_versioning() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
  fonte text := app_private.activity_source();
  ultimo public.page_versions%rowtype;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.updated_by := coalesce(ator, new.created_by);
    new.updated_source := fonte;
    return new;
  end if;

  -- Versao e autoria so mudam pelo banco.
  new.version := old.version;
  new.updated_by := old.updated_by;
  new.updated_source := old.updated_source;
  if new.title is not distinct from old.title and new.content_md is not distinct from old.content_md then
    return new;
  end if;

  new.version := old.version + 1;
  new.updated_by := coalesce(ator, old.updated_by);
  new.updated_source := fonte;

  if old.content_md = '' then
    return new;
  end if;

  select * into ultimo from public.page_versions v
   where v.page_id = old.id order by v.created_at desc, v.id desc limit 1;

  if ultimo.id is not null and ultimo.title = old.title and ultimo.content_md = old.content_md then
    return new;
  end if;

  if ultimo.id is null
     or ultimo.created_at < now() - interval '10 minutes'
     or old.updated_by is distinct from ator
     or old.updated_source is distinct from fonte
     or fonte = 'mcp'
     or exists (select 1 from public.page_versions v
                 where v.page_id = old.id and v.content_md = new.content_md and v.title = new.title) then
    insert into public.page_versions (page_id, version, title, content_md, saved_by, source, created_at)
    values (old.id, old.version, old.title, old.content_md, old.updated_by, old.updated_source, old.updated_at);
  end if;
  return new;
end $$;
create trigger pages_versioning before insert or update on public.pages
  for each row execute function app_private.page_versioning();

-- ---------------------------------------------------------------------------
-- 3. Arvore: a mae precisa ser do mesmo projeto, nao estar arquivada e nao ser
--    a propria pagina nem uma descendente dela (mover para dentro de si faria um
--    ciclo e a pagina sumiria da arvore).
-- ---------------------------------------------------------------------------

create or replace function app_private.guard_page_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is null then
    return new;
  end if;
  if not exists (
       select 1 from public.pages p
        where p.id = new.parent_id and p.project_id = new.project_id and p.id <> new.id) then
    raise exception 'A página-mãe não pertence ao projeto' using errcode = '23514';
  end if;
  if new.archived_at is null and exists (
       select 1 from public.pages p where p.id = new.parent_id and p.archived_at is not null) then
    raise exception 'A página-mãe está arquivada' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and exists (
       with recursive acima(id, parent_id) as (
         select p.id, p.parent_id from public.pages p where p.id = new.parent_id
         union
         select p.id, p.parent_id from public.pages p join acima a on p.id = a.parent_id
       )
       select 1 from acima where acima.id = new.id) then
    raise exception 'A página não pode ficar dentro de si mesma' using errcode = '23514';
  end if;
  return new;
end $$;

-- O trigger da 0004 so olhava parent_id. Restaurar tambem passa pela regra.
drop trigger pages_guard_parent on public.pages;
create trigger pages_guard_parent before insert or update of parent_id, archived_at on public.pages
  for each row execute function app_private.guard_page_parent();

-- Restaurar uma pagina cuja mae segue arquivada a leva para a raiz.
create function app_private.page_unarchive_orphan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is null and old.archived_at is not null and new.parent_id is not null
     and exists (select 1 from public.pages p where p.id = new.parent_id and p.archived_at is not null) then
    new.parent_id := null;
  end if;
  return new;
end $$;
-- O nome comeca com "a" para rodar antes de pages_guard_parent (ordem alfabetica).
create trigger pages_a_unarchive_orphan before update of archived_at on public.pages
  for each row execute function app_private.page_unarchive_orphan();

-- Arquivar leva as sub-paginas junto, com a mesma data. Restaurar traz de volta so
-- as que foram arquivadas junto; as que ja estavam arquivadas continuam.
create function app_private.page_archive_cascade() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is not null and old.archived_at is null then
    update public.pages set archived_at = new.archived_at
     where parent_id = new.id and archived_at is null;
  elsif new.archived_at is null and old.archived_at is not null then
    update public.pages set archived_at = null
     where parent_id = new.id and archived_at = old.archived_at;
  end if;
  return null;
end $$;
create trigger pages_archive_cascade after update of archived_at on public.pages
  for each row when (old.archived_at is distinct from new.archived_at)
  execute function app_private.page_archive_cascade();

-- ---------------------------------------------------------------------------
-- 4. Pagina "Visao geral" em todo projeto novo, a partir do modelo. Os projetos
--    que ja existem e ainda nao tem pagina recebem a sua.
-- ---------------------------------------------------------------------------

create function app_private.overview_template() returns text
language sql immutable set search_path = '' as $$
  select string_agg(linha, E'\n' order by n) from unnest(array[
    '> Os dados sobre o projeto ficam aqui. Não guarde senhas nesta página.',
    '',
    '## Cliente',
    '',
    '- Nome:',
    '- Responsável:',
    '',
    '## Objetivo',
    '',
    '## Stack',
    '',
    '## Repositório',
    '',
    '## Ambientes',
    '',
    '- Produção:',
    '- Homologação:',
    '- Local:',
    '',
    '## Contatos',
    '',
    '## Decisões',
    '',
    '## Links'
  ]) with ordinality as l(linha, n);
$$;

create function app_private.seed_project_overview() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pages (project_id, title, content_md, sort_order, created_by)
  values (new.id, 'Visão geral', app_private.overview_template(), 1, new.created_by);
  return null;
end $$;
create trigger projects_seed_overview after insert on public.projects
  for each row execute function app_private.seed_project_overview();

insert into public.pages (project_id, title, content_md, sort_order, created_by)
select p.id, 'Visão geral', app_private.overview_template(), 1, p.created_by
  from public.projects p
 where not exists (select 1 from public.pages x where x.project_id = p.id);

-- ---------------------------------------------------------------------------
-- 5. Realtime: a arvore e o editor aberto ouvem as paginas do projeto. O evento so
--    chega a quem passa pela policy de select.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.pages;

-- ---------------------------------------------------------------------------
-- 6. Privilegios. Nenhuma funcao nova e usada em policy: todas so em triggers.
--    `updated_source` fica fora do grant de update, como `version`.
-- ---------------------------------------------------------------------------

revoke all on function
  app_private.page_versioning(),
  app_private.guard_page_parent(),
  app_private.page_unarchive_orphan(),
  app_private.page_archive_cascade(),
  app_private.overview_template(),
  app_private.seed_project_overview()
from public, anon, authenticated;
