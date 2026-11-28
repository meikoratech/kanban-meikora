-- Advisor `auth_rls_initplan`: a policy de insert de oauth_mfa_clients chamava auth.jwt()
-- dentro da expressao. Mesmo resultado, agora avaliado uma vez por consulta.
drop policy oauth_mfa_clients_insert on public.oauth_mfa_clients;
create policy oauth_mfa_clients_insert on public.oauth_mfa_clients for insert to authenticated
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) ->> 'aal') = 'aal2');
