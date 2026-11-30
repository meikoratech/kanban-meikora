#!/usr/bin/env bash
# Liga o envio de e-mail em producao. Rode uma vez, na raiz do repositorio:
#   KANBAN_SUPABASE_REF=<project-ref> KANBAN_APP_URL=<app-url> bash scripts/configurar-email-producao.sh
# O ref e o subdominio de NEXT_PUBLIC_SUPABASE_URL nas variaveis do Worker, e o app e o
# endereco https do Worker.
# 1. Grava a chave do MillionSend no Worker (pede para colar).
# 2. Gera um segredo novo e grava no Worker e no Vault do Supabase, para o banco
#    poder chamar /api/internal/send-email. O segredo nunca aparece na tela.
# Pode rodar de novo: troca o segredo nos dois lugares.
set -euo pipefail
cd "$(dirname "$0")/.."

REF="${KANBAN_SUPABASE_REF:-}"
case "$REF" in
  "") echo "Defina KANBAN_SUPABASE_REF com o ref do projeto Supabase (o subdominio de NEXT_PUBLIC_SUPABASE_URL nas variaveis do Worker)."; exit 1 ;;
  *[!a-z0-9]*) echo "KANBAN_SUPABASE_REF invalido: use o ref do projeto (so letras minusculas e numeros)."; exit 1 ;;
esac
APP="${KANBAN_APP_URL:-}"
case "$APP" in
  "") echo "Defina KANBAN_APP_URL com o endereco https do app (o mesmo da instancia do KANBAN_SUPABASE_REF)."; exit 1 ;;
  https://*) ;;
  *) echo "KANBAN_APP_URL invalido: use o endereco https do app."; exit 1 ;;
esac
case "$APP" in
  *[!A-Za-z0-9./:_-]*) echo "KANBAN_APP_URL invalido: use so o endereco base, sem aspas nem parametros."; exit 1 ;;
esac
URL="${APP%/}/api/internal/send-email"
echo "Projeto Supabase: $REF"
echo "Endereco gravado no Vault: $URL"
WRANGLER=./node_modules/.bin/wrangler
SEGREDO=$(openssl rand -hex 32)
SQL=$(mktemp)
trap 'rm -f "$SQL"' EXIT

echo "1/3 Cole a API key do MillionSend (começa com ms_) e tecle Enter:"
$WRANGLER secret put MILLIONSEND_API_KEY

echo "2/3 Gravando o segredo do Worker..."
printf '%s' "$SEGREDO" | $WRANGLER secret put EMAIL_WEBHOOK_SECRET

echo "3/3 Gravando a URL e o segredo no Vault do Supabase..."
cat > "$SQL" <<SQL
delete from vault.secrets where name in ('email_worker_url', 'email_webhook_secret');
select vault.create_secret('$URL', 'email_worker_url');
select vault.create_secret('$SEGREDO', 'email_webhook_secret');
SQL
supabase db query --linked --project-ref "$REF" --file "$SQL" > /dev/null
supabase db query --linked --project-ref "$REF" "select name from vault.secrets order by name" | grep -o 'email_[a-z_]*' | sort -u

echo "Pronto. Devem aparecer email_webhook_secret e email_worker_url logo acima."
