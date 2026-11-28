-- Convites: em update, so as colunas que o app renova ao convidar de novo
-- (saveInvitation em src/server/services/members.ts). id, workspace_id, email e
-- created_at ficam fixos: convite para outro e-mail ou workspace e outro convite.
-- accepted_at continua editavel porque o reconvite volta o convite para pendente.
-- O revoke na tabela tambem tira o privilegio de cada coluna.
revoke update on public.invitations from authenticated;
grant update (role, project_ids, invited_by, expires_at, accepted_at)
  on public.invitations to authenticated;
