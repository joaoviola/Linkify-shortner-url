#!/usr/bin/env bash
#
# Gera o pacote para enviar a uma hospedagem compartilhada (cPanel/Plesk).
#
#   bash deploy/empacotar.sh
#
# Produz ../linkify-deploy.zip (ou .tar.gz, se nao houver como gerar zip).
# Funciona no Linux, no macOS e no Windows (Git Bash).
#
# Ficam FORA do pacote, de proposito:
#   node_modules/  -> instale no servidor, pelo botao "Run NPM Install" do
#                     painel, para que os modulos nativos sejam compilados para
#                     o Node e o Linux de la
#   .env           -> contem segredos; configure no servidor
#   db/data        -> seu banco local, nao deve sobrescrever o de producao
#   .git/, logs/   -> desnecessarios em producao

set -euo pipefail

cd "$(dirname "$0")/.."
RAIZ="$(pwd)"

NOME="linkify-deploy"
STAGING="$(mktemp -d)"
ALVO="$STAGING/$NOME"

limpar() { rm -rf "$STAGING"; }
trap limpar EXIT

echo "Montando a copia limpa..."
mkdir -p "$ALVO"

# tar faz a copia respeitando as exclusoes, de forma portavel
tar -cf - \
  --exclude="./node_modules" \
  --exclude="./.git" \
  --exclude="./.github" \
  --exclude="./.env" \
  --exclude="./db/data" \
  --exclude="./logs" \
  --exclude="./.vscode" \
  --exclude="./.idea" \
  --exclude="./dump.rdb" \
  --exclude="*.log" \
  --exclude=".DS_Store" \
  . | tar -xf - -C "$ALVO"

# o banco e os logs precisam existir como pastas vazias no servidor
mkdir -p "$ALVO/db" "$ALVO/logs"
touch "$ALVO/logs/.gitkeep"

ARQUIVOS="$(find "$ALVO" -type f | wc -l | tr -d ' ')"
echo "  $ARQUIVOS arquivos."

echo "Comprimindo..."
if command -v zip >/dev/null 2>&1; then
  DESTINO="$RAIZ/../$NOME.zip"
  rm -f "$DESTINO"
  ( cd "$STAGING" && zip -r -q "$DESTINO" "$NOME" )

elif command -v powershell.exe >/dev/null 2>&1; then
  # Windows sem o utilitario zip: usa o helper em PowerShell.
  # Nao usamos Compress-Archive porque o PowerShell 5.1 grava os caminhos com
  # "\", e o Linux extrairia tudo achatado, com o nome todo numa linha.
  DESTINO="$RAIZ/../$NOME.zip"
  rm -f "$DESTINO"
  powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass \
    -File "$(cd "$RAIZ/deploy" && pwd -W)/zip-windows.ps1" \
    -Origem "$(cd "$STAGING" && pwd -W)/$NOME" \
    -Destino "$(cd "$RAIZ/.." && pwd -W)/$NOME.zip"

else
  echo "  Sem 'zip' e sem PowerShell - gerando tar.gz."
  DESTINO="$RAIZ/../$NOME.tar.gz"
  rm -f "$DESTINO"
  ( cd "$STAGING" && tar -czf "$DESTINO" "$NOME" )
fi

[ -f "$DESTINO" ] || { echo "ERRO: o pacote nao foi gerado." >&2; exit 1; }

CAMINHO="$(cd "$(dirname "$DESTINO")" && pwd)/$(basename "$DESTINO")"
TAMANHO="$(du -h "$DESTINO" | cut -f1)"

cat <<FIM

Pacote gerado: $CAMINHO  ($TAMANHO)

Proximos passos no cPanel (detalhes no DEPLOY.md, secao "Caminho B"):
  1. File Manager -> envie o pacote para uma pasta FORA de public_html
     (ex: /home/USUARIO/linkify) e extraia ali
  2. Setup Node.js App -> Create Application
       Application root       = linkify
       Application startup    = app.js
       Application URL        = seu dominio ou subdominio
  3. Cadastre as variaveis de ambiente (JWT_SECRET, DEFAULT_DOMAIN, DB_*)
  4. Run NPM Install
  5. Rode as migracoes: node deploy/migrate.js (via SSH ou terminal do painel)
  6. Acesse https://SEU-DOMINIO/create-admin

FIM
