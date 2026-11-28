-- Cria o workspace e torna dona a conta que ja existe no Auth de producao.
-- O trigger de invitations consome o convite na hora. Roda uma unica vez.
-- Passe o e-mail da conta dona na linha de comando (nunca grave no arquivo):
--   psql "$DATABASE_URL" -v owner_email='voce@exemplo.com' -f deploy/producao/dono.sql
with ws as (
  insert into public.workspaces (name, slug)
  values ('Meikora', 'meikora')
  returning id
)
insert into public.invitations (workspace_id, email, role)
select id, :'owner_email', 'owner' from ws
returning email, role;
