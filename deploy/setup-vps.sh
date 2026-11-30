#!/usr/bin/env bash
#
# Prepara o Linkify numa VPS Linux: dependencias do projeto, .env, banco.
#
#   bash deploy/setup-vps.sh
#
# O que o script faz:
#   1. confere a versao do Node
#   2. instala as dependencias de producao (npm ci --omit=dev)
#   3. cria o .env a partir do modelo, com JWT_SECRET gerado
#   4. pede o dominio e aplica no .env
#   5. roda as migracoes do banco
#
# O que ele NAO faz (faca a mao, seguindo o DEPLOY.md):
#   - instalar Node, Nginx, Apache, Postgres ou MySQL
#   - configurar proxy reverso e certificado SSL
#   - registrar o servico no systemd/pm2
#
# Nada e sobrescrito: se o .env ja existir, o script para e avisa.

set -euo pipefail

cd "$(dirname "$0")/.."
RAIZ="$(pwd)"

info()  { printf '\n\033[1;34m==>\033[0m %s\n' "$1"; }
ok()    { printf '    \033[0;32mok\033[0m %s\n' "$1"; }
aviso() { printf '    \033[0;33m!\033[0m  %s\n' "$1"; }
erro()  { printf '\n\033[0;31mERRO:\033[0m %s\n\n' "$1" >&2; exit 1; }

# ---------------------------------------------------------------- 1. Node ----
info "Verificando o Node.js"

command -v node >/dev/null 2>&1 || erro "Node.js nao encontrado. Instale a versao 20 LTS ou superior antes de continuar (veja DEPLOY.md)."

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  erro "Node $(node -v) e antigo demais. O projeto precisa da versao 20 ou superior."
fi
ok "Node $(node -v)"
ok "npm $(npm -v)"

# -------------------------------------------------------- 2. dependencias ----
info "Instalando as dependencias de producao"

if [ -f package-lock.json ]; then
  npm ci --omit=dev
else
  npm install --omit=dev
fi
ok "dependencias instaladas"

# ------------------------------------------------------------------ 3. env ---
info "Preparando o .env"

if [ -f .env ]; then
  aviso ".env ja existe - mantido como esta, nada foi alterado."
  aviso "Para recriar do zero: mv .env .env.bak && bash deploy/setup-vps.sh"
else
  [ -f .env.production.example ] || erro ".env.production.example nao encontrado. Voce esta na raiz do projeto?"

  cp .env.production.example .env

  JWT="$(node deploy/gerar-jwt.js)"
  # | como delimitador do sed: o hex do JWT nunca contem |
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$JWT|" .env
  ok "JWT_SECRET gerado"

  printf '\n    Dominio publico do encurtador, sem http:// (ex: links.seudominio.com)\n'
  printf '    Deixe em branco para preencher depois a mao: '
  read -r DOMINIO || DOMINIO=""

  if [ -n "$DOMINIO" ]; then
    # tira protocolo e barra final, se a pessoa colar a URL completa
    DOMINIO="${DOMINIO#http://}"
    DOMINIO="${DOMINIO#https://}"
    DOMINIO="${DOMINIO%/}"
    sed -i "s|^DEFAULT_DOMAIN=.*|DEFAULT_DOMAIN=$DOMINIO|" .env
    ok "DEFAULT_DOMAIN=$DOMINIO"
  else
    aviso "DEFAULT_DOMAIN segue com o valor de exemplo - ajuste antes de subir."
  fi

  chmod 600 .env
  ok ".env criado com permissao 600 (somente o dono le)"
fi

# ---------------------------------------------------------------- 4. banco ---
info "Criando as tabelas do banco"

mkdir -p db logs

if node deploy/migrate.js; then
  ok "banco pronto"
else
  erro "As migracoes falharam. Confira o bloco de banco no .env e rode de novo: node deploy/migrate.js"
fi

# ------------------------------------------------------------- 5. proximos ---
DOM_FINAL="$(grep -E '^DEFAULT_DOMAIN=' .env | cut -d= -f2-)"
PORTA="$(grep -E '^PORT=' .env | cut -d= -f2- || echo 3000)"

cat <<FIM

----------------------------------------------------------------------
Projeto preparado em: $RAIZ
----------------------------------------------------------------------

Teste agora, em primeiro plano:

    npm start
    curl -I http://127.0.0.1:${PORTA:-3000}/api/v2/health

Faltam estes passos (detalhados no DEPLOY.md):

  1. Deixar o app rodando sempre
         pm2 start ecosystem.config.js && pm2 save && pm2 startup
     ou
         sudo cp deploy/linkify.service /etc/systemd/system/
         sudo systemctl enable --now linkify

  2. Proxy reverso + HTTPS
         deploy/nginx-linkify.conf    (Nginx)
         deploy/apache-linkify.conf   (Apache)
         sudo certbot --nginx -d ${DOM_FINAL:-links.seudominio.com}

  3. Abrir https://${DOM_FINAL:-seu-dominio}/create-admin e criar a conta de
     administrador. Esse endereco funciona uma unica vez.

  4. Revisar o .env: SMTP (MAIL_*), ENABLE_RATE_LIMIT e DISALLOW_REGISTRATION.

FIM
