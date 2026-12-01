#!/usr/bin/env bash
# E-mail do Auth (convite e senha) e webhook do MillionSend em producao.
# Rode uma vez, na raiz do repositorio:
#   KANBAN_SUPABASE_REF=<project-ref> bash scripts/configurar-auth-producao.sh
# O ref e o subdominio de NEXT_PUBLIC_SUPABASE_URL nas variaveis do Worker.
# 1. Gera o segredo do hook `send_email`, grava no Worker e liga o hook no Auth
#    (supabase config push com deploy/producao). O segredo nunca aparece na tela.
# 2. Grava no Worker o segredo do webhook do MillionSend (pede para colar).
# Pode rodar de novo: troca o segredo do hook nos dois lugares.
# O endereco do app vem de deploy/producao/supabase/config.toml.
set -euo pipefail
cd "$(dirname "$0")/.."

REF="${KANBAN_SUPABASE_REF:-}"
case "$REF" in
  "") echo "Defina KANBAN_SUPABASE_REF com o ref do projeto Supabase (o subdominio de NEXT_PUBLIC_SUPABASE_URL nas variaveis do Worker)."; exit 1 ;;
  *[!a-z0-9]*) echo "KANBAN_SUPABASE_REF invalido: use o ref do projeto (so letras minusculas e numeros)."; exit 1 ;;
esac
echo "Projeto Supabase: $REF"
WRANGLER=./node_modules/.bin/wrangler
HOOK_SECRET="v1,whsec_$(openssl rand -base64 32)"

echo "1/3 Gravando o segredo do hook de e-mail no Worker..."
printf '%s' "$HOOK_SECRET" | $WRANGLER secret put SEND_EMAIL_HOOK_SECRET

echo "2/3 Ligando o hook no Auth do Supabase (responda Y para o hook send_email)..."
SEND_EMAIL_HOOK_SECRET="$HOOK_SECRET" supabase config push --project-ref "$REF" --workdir deploy/producao

# O painel do MillionSend mostra o segredo uma vez: quem criou o webhook o deixa neste
# arquivo (ignorado pelo git), que e apagado depois de gravado.
ARQUIVO=.secrets/millionsend-webhook-secret
if [ -f "$ARQUIVO" ]; then
  echo "3/3 Gravando o segredo do webhook do MillionSend (de $ARQUIVO)..."
  $WRANGLER secret put MILLIONSEND_WEBHOOK_SECRET < "$ARQUIVO"
  rm -f "$ARQUIVO"
else
  echo "3/3 Cole o segredo do webhook do MillionSend (começa com whsec_) e tecle Enter."
  echo "    Se perdeu o segredo: painel do MillionSend > Webhooks > ... > Rotate secret."
  $WRANGLER secret put MILLIONSEND_WEBHOOK_SECRET
fi

echo
echo "Pronto. Confira:"
$WRANGLER secret list | grep -o '"name": *"[A-Z_]*"' | sort
echo "Devem aparecer EMAIL_WEBHOOK_SECRET, MILLIONSEND_API_KEY, MILLIONSEND_WEBHOOK_SECRET,"
echo "SEND_EMAIL_HOOK_SECRET e SUPABASE_SERVICE_ROLE_KEY."
