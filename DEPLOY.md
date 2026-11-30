# Guia de instalação — Linkify (Kutt 3.2.6)

Encurtador de URLs em Node.js. Este guia cobre os dois cenários pedidos, **sem
abrir mão de nenhuma funcionalidade**:

- **Caminho A — VPS** (Ubuntu, Debian, AlmaLinux): controle total, melhor opção.
- **Caminho B — Hospedagem compartilhada** (cPanel, Plesk, CloudLinux): funciona,
  desde que o plano ofereça **"Setup Node.js App"**.

> **Antes de escolher o Caminho B:** hospedagem compartilhada só serve se o painel
> tiver suporte a aplicações Node.js. Se o plano só oferece PHP, o encurtador não
> roda — nesse caso vá de VPS.

---

## Índice

1. [O que já está pronto](#1-o-que-já-está-pronto)
2. [Funcionalidades e o que cada uma exige](#2-funcionalidades-e-o-que-cada-uma-exige)
3. [Caminho A — VPS](#3-caminho-a--vps)
4. [Caminho B — Hospedagem compartilhada (cPanel)](#4-caminho-b--hospedagem-compartilhada-cpanel)
5. [Primeiro acesso: criar o administrador](#5-primeiro-acesso-criar-o-administrador)
6. [Variáveis de ambiente](#6-variáveis-de-ambiente)
7. [Backup](#7-backup)
8. [Atualizar para uma versão nova](#8-atualizar-para-uma-versão-nova)
9. [Problemas comuns](#9-problemas-comuns)
10. [Relatório de cada link](#10-relatório-de-cada-link)
11. [Modelos de e-mail](#11-modelos-de-e-mail)
12. [Pixels e conversões](#12-pixels-e-conversões)
13. [Conferir o rastreamento antes de publicar](#13-conferir-o-rastreamento-antes-de-publicar)

---

## 1. O que já está pronto

O repositório foi clonado, as dependências instaladas, o banco criado e o app
testado localmente (subiu na porta 3000, `/api/v2/health` respondeu `200`).

Além disso o projeto foi personalizado: marca própria (Linkify), interface em
português, menu lateral, painel de configuração do site, espaços de anúncio e
indexação configurável. O detalhamento está na seção 5.1.

Arquivos de **infraestrutura** adicionados:

| Arquivo | Para que serve |
|---|---|
| `app.js` | Ponto de entrada para hospedagem compartilhada (o Passenger procura por esse nome). Ajusta `NODE_ENV`, sanitiza `PORT` e chama `server/server.js`. |
| `.env.production.example` | Modelo de configuração de produção, comentado em português. |
| `ecosystem.config.js` | Configuração do pm2, para VPS. |
| `deploy/setup-vps.sh` | Instala dependências, cria o `.env` com `JWT_SECRET`, roda as migrações. |
| `deploy/empacotar.sh` | Gera o `.zip` para enviar à hospedagem compartilhada. |
| `deploy/migrate.js` | Cria/atualiza as tabelas sem depender do binário do knex. |
| `deploy/gerar-jwt.js` | Gera um `JWT_SECRET` forte. |
| `deploy/linkify.service` | Serviço systemd (alternativa ao pm2). |
| `deploy/nginx-linkify.conf` | Proxy reverso Nginx. |
| `deploy/apache-linkify.conf` | Proxy reverso Apache. |
| `deploy/zip-windows.ps1` | Auxiliar do empacotador no Windows. |
| `worker/index.js` | Cloudflare Worker de borda, que cacheia os redirecionamentos (seção 3.10). |
| `worker/wrangler.toml` | Configuração e rota do Worker. |
| `test/isolamento.test.js` | Prova que um usuário não acessa dados de outro. |
| `test/worker.test.mjs` | Testa a lógica de cache e os cabeçalhos do Worker. |
| `test/fluxo.test.js` | Prova o caminho do link de ponta a ponta: criar, abrir, ver a espera, chegar ao destino. |
| `test/seo.test.js` | Valida os dados estruturados e as meta tags da página inicial. |
| `test/admin.test.js` | Prova que salvar, apagar um campo, desmarcar e excluir no painel realmente persiste. |
| `worker/container.js` | Worker que publica o app em Cloudflare Containers (seção 3.11). |
| `worker/wrangler-container.toml` | Configuração do deploy em Containers. |

Arquivos de **aplicação** adicionados:

| Arquivo | Para que serve |
|---|---|
| `server/settings.js` | Catálogo das configurações editáveis e cache de leitura síncrona. Para criar uma opção nova no painel, basta acrescentá-la aqui. |
| `server/queries/setting.queries.js` | Leitura e gravação da tabela `settings`. |
| `server/models/setting.model.js` | Esquema da tabela `settings`. |
| `server/migrations/20261126120000_settings.js` | Migração que cria a tabela. |
| `server/handlers/settings.handler.js` | Valida e salva o formulário do painel. |
| `server/routes/settings.routes.js` | `POST /api/admin/settings`, só para admin. |
| `server/routes/seo.routes.js` | `robots.txt`, `ads.txt` e `sitemap.xml` dinâmicos. |
| `server/views/admin_settings.hbs` | Página do painel de configuração. |
| `server/views/partials/admin/settings/form.hbs` | Abas e formulário, gerados do catálogo. |
| `server/views/partials/sidebar.hbs` | Menu lateral, exibido somente dentro da conta. |
| `server/views/partials/public_header.hbs` | Cabeçalho das páginas públicas. |
| `server/app.js` | App Express sem o `listen`, compartilhado entre VPS e serverless. |
| `server/views/homepage.hbs` | Página pública de apresentação. |
| `server/views/dashboard.hbs` | Painel da conta, com o resumo. |
| `server/views/links.hbs` | Página "Meus links". |
| `server/views/privacy.hbs` | Política de privacidade. |
| `server/views/cookies.hbs` | Política de cookies. |

O pacote para hospedagem compartilhada **já foi gerado**:
`../linkify-deploy.zip` (sem `node_modules`, sem `.env`, sem banco local).

---

## 2. Funcionalidades e o que cada uma exige

Nada aqui depende de Docker, de Redis ou de um banco específico. A coluna
"Exige" diz o que precisa estar configurado para a funcionalidade existir.

| Funcionalidade | Exige |
|---|---|
| Encurtar links, endereço personalizado, descrição | nada |
| Link protegido por senha | nada |
| Expiração automática do link | nada (o cron roda dentro do próprio app) |
| QR Code do link | nada (gerado no navegador) |
| Estatísticas: visitas, navegador, sistema, referenciador | nada |
| Estatísticas **por país** | `TRUST_PROXY=true` + proxy enviando `X-Forwarded-For` |
| Domínios personalizados dos usuários | apontar o DNS e emitir SSL do domínio |
| Página inicial pública de apresentação | nada |
| Painel da conta com resumo (links, cliques, 7 dias, top link) | nada |
| Cliques e barra de desempenho na lista de links | nada |
| Painel admin: usuários, links, domínios, banimentos | nada |
| Painel de configuração do site (`/admin/settings`) | nada |
| Redirecionamento cacheado na borda da Cloudflare | publicar o Worker (seção 3.10) |
| Anúncios nas cinco posições | colar os códigos da sua rede no painel |
| `robots.txt`, `ads.txt` e `sitemap.xml` | nada (gerados conforme o painel) |
| Dois domínios separados (site e links curtos) | nada |
| Interface em português | nada |
| API REST v2 com chave de API | nada |
| QR Code com download em PNG | nada |
| Gerenciador de redes de anúncio (AdSense, Adsterra, Monetag, PropellerAds) | colar os códigos da rede |
| Página de espera monetizada, com contagem e botão | ligar na aba Página de espera |
| Uma rede em várias posições ao mesmo tempo | nada |
| Diagnóstico da configuração no painel | nada |
| Política de privacidade e de cookies | nada (texto padrão pronto, editável) |
| Aviso de cookies | ligar na aba Rodapé do painel |
| Denúncia de link abusivo (`/report`) | SMTP + e-mail de denúncias, na aba E-mail |
| Cadastro público de usuários | SMTP configurado na aba E-mail |
| Recuperar senha / trocar e-mail | SMTP configurado na aba E-mail |
| Login único (SSO) | `OIDC_ENABLED=true` + dados do provedor |
| Limite de tentativas por IP | `ENABLE_RATE_LIMIT=true` (funciona sem Redis) |
| Fila assíncrona de visitas | `REDIS_ENABLED=true` — **opcional**, veja abaixo |

**Isolamento entre contas:** um usuário não alcança link, estatística, domínio
nem dado de conta de outro, e usuário comum não entra em nenhuma rota de
administração. Isso é verificado por um teste automatizado — rode
`npm test` com o app no ar (ele cria dois usuários, tenta os acessos cruzados e
apaga os dois no final).

**Sobre o Redis:** sem ele nada deixa de funcionar. A diferença é que cada visita
é contabilizada na própria requisição em vez de entrar numa fila, e o rate limit
conta em memória em vez de no Redis. Só vale ligar em VPS com tráfego alto.
Hospedagem compartilhada praticamente nunca oferece Redis — e isso não é um
problema.

**Sobre o e-mail:** é o único item que, se ficar de fora, desliga funcionalidades
de verdade (cadastro público, recuperação de senha, denúncias). Vale configurar
o SMTP nos dois cenários. Qualquer provedor serve: o SMTP da própria hospedagem,
Gmail com senha de app, Brevo, Resend, Amazon SES, Mailgun.

---

## 3. Caminho A — VPS

### 3.1 Pré-requisitos

- Ubuntu 22.04/24.04, Debian 12 ou AlmaLinux 9
- Node.js **20 ou superior** (testado na 24)
- um domínio ou subdomínio com registro DNS tipo `A` apontando para o IP da VPS
- acesso root ou sudo

Instalar o Node (Ubuntu/Debian):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

### 3.2 Enviar o projeto

```bash
sudo mkdir -p /var/www/linkify && sudo chown "$USER":"$USER" /var/www/linkify
```

```bash
git clone "https://github.com/joaoviola/Linkify-URL-Shortener..git" /var/www/linkify
```

Se preferir enviar os arquivos da sua máquina em vez de clonar, use o zip gerado
por `deploy/empacotar.sh` e extraia em `/var/www/linkify`.

### 3.3 Instalação automática

```bash
cd /var/www/linkify && bash deploy/setup-vps.sh
```

O script confere a versão do Node, instala as dependências de produção, cria o
`.env` com um `JWT_SECRET` novo, pergunta o domínio, roda as migrações e lista o
que falta. **Não sobrescreve um `.env` existente.**

Se preferir fazer à mão:

```bash
npm ci --omit=dev
cp .env.production.example .env
node deploy/gerar-jwt.js
nano .env
chmod 600 .env
node deploy/migrate.js
```

(cole a saída do `gerar-jwt` em `JWT_SECRET` e ajuste `DEFAULT_DOMAIN` e o bloco
do banco antes de migrar)

### 3.4 Escolher o banco

| Banco | Quando usar | Configuração |
|---|---|---|
| **SQLite** (padrão) | um processo só; o caso da maioria | já vem pronto, nada a fazer |
| **PostgreSQL** | se for rodar em cluster (vários processos) | bloco "Opção 3" do `.env` |
| **MySQL/MariaDB** | se o servidor já tem MySQL | bloco "Opção 2" do `.env` |

Os três têm suporte completo no código. O SQLite guarda tudo em `db/data` —
simples de copiar e de restaurar.

Se escolher Postgres:

```bash
sudo apt install -y postgresql
```

```bash
sudo -u postgres psql -c "CREATE USER kutt WITH PASSWORD 'TROQUE_ESTA_SENHA';"
```

```bash
sudo -u postgres psql -c "CREATE DATABASE kutt OWNER kutt;"
```

Depois ajuste o bloco "Opção 3" no `.env` e rode `node deploy/migrate.js` de novo.

### 3.5 Testar antes de publicar

```bash
cd /var/www/linkify && npm start
```

Em outro terminal:

```bash
curl -i http://127.0.0.1:3000/api/v2/health
```

Deve responder `200 OK`. Encerre com `Ctrl+C`.

### 3.6 Manter o app rodando

**Opção 1 — pm2** (mais simples):

```bash
sudo npm install -g pm2
```

```bash
cd /var/www/linkify && mkdir -p logs && pm2 start ecosystem.config.js && pm2 save
```

```bash
pm2 startup
```

(o `pm2 startup` imprime um comando com `sudo` — execute o que ele mostrar)

Operação: `pm2 logs linkify`, `pm2 restart linkify`, `pm2 status`.

**Opção 2 — systemd** (sem dependência extra):

```bash
sudo cp deploy/linkify.service /etc/systemd/system/
```

```bash
sudo nano /etc/systemd/system/linkify.service
```

Ajuste `User` e `WorkingDirectory`, depois:

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now linkify && sudo systemctl status linkify
```

Logs ao vivo:

```bash
sudo journalctl -u linkify -f
```

> Com SQLite mantenha **um processo só** (`instances: 1`). Vários processos
> gravando no mesmo arquivo causam `database is locked`. Para rodar em cluster,
> migre para Postgres ou MySQL primeiro.

### 3.7 Proxy reverso e HTTPS

Com Nginx:

```bash
sudo apt install -y nginx
```

```bash
sudo cp deploy/nginx-linkify.conf /etc/nginx/sites-available/linkify
```

```bash
sudo nano /etc/nginx/sites-available/linkify
```

Troque `links.seudominio.com` pelo seu domínio e ative:

```bash
sudo ln -s /etc/nginx/sites-available/linkify /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
```

Certificado gratuito (o certbot edita o arquivo sozinho e já cria o redirect de
HTTP para HTTPS):

```bash
sudo apt install -y certbot python3-certbot-nginx
```

```bash
sudo certbot --nginx -d links.seudominio.com
```

Se o servidor já roda Apache, use `deploy/apache-linkify.conf` em vez do Nginx —
o arquivo traz as instruções no cabeçalho.

Depois do SSL, confirme no `.env`:

```
DEFAULT_DOMAIN=links.seudominio.com
TRUST_PROXY=true
CUSTOM_DOMAIN_USE_HTTPS=true
```

e reinicie (`pm2 restart linkify` ou `sudo systemctl restart linkify`).

### 3.8 Firewall

```bash
sudo ufw allow OpenSSH && sudo ufw allow "Nginx Full" && sudo ufw enable
```

A porta 3000 **não** deve ficar aberta para a internet: quem fala com ela é o
proxy, por `127.0.0.1`.

### 3.9 Redis (opcional)

```bash
sudo apt install -y redis-server
```

No `.env`: `REDIS_ENABLED=true`. Reinicie o app.

### 3.10 Cloudflare Worker na borda (opcional, recomendado)

**Antes de tudo, o que este Worker é e o que não é.** O app não roda dentro de um
Cloudflare Worker — é Express com módulo nativo (`better_sqlite3.node`), lê 108 MB
de base de IPs do disco e abre sockets TCP para banco e SMTP. Nada disso existe
no runtime dos Workers. O Worker em `worker/` fica **na frente** da sua VPS e faz
uma coisa só: devolver o redirecionamento do link curto a partir do cache da
Cloudflare, no data center mais perto do visitante.

O ganho é de **latência**: um clique em link já visto responde em poucos
milissegundos, sem atravessar a internet até a sua VPS. Não é ganho de carga —
as estatísticas são do app, então cada clique servido do cache é comunicado à
origem em segundo plano, fora do caminho crítico do visitante.

**A contagem de cliques continua exata.** Em cache MISS a requisição vai à
origem, que conta; em cache HIT a origem não foi consultada, então o Worker
reporta uma vez. Nunca duas, nunca zero.

#### Passo 1 — DNS

No painel da Cloudflare, no DNS do seu domínio:

| Tipo | Nome | Conteúdo | Proxy |
|---|---|---|---|
| `A` | `links` | IP da VPS | **laranja** (proxied) |
| `A` | `origin` | IP da VPS | **cinza** (DNS only) |

O registro `origin` cinza é obrigatório. É por ele que o Worker fala com a VPS;
se ele apontasse para o hostname proxied, a requisição voltaria para o Worker e
entraria em laço.

#### Passo 2 — certificado para o hostname da origem

```bash
sudo certbot --nginx -d links.seudominio.com -d origin.seudominio.com
```

E adicione `origin.seudominio.com` ao `server_name` do Nginx:

```bash
sudo nano /etc/nginx/sites-available/linkify
```

```
server_name links.seudominio.com origin.seudominio.com;
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

#### Passo 3 — publicar o Worker

```bash
npm install -g wrangler
```

```bash
cd worker && nano wrangler.toml
```

Ajuste três coisas: `pattern` (o domínio dos links), `zone_name` (o domínio raiz)
e `ORIGIN` (`https://origin.seudominio.com`).

```bash
wrangler login && wrangler deploy
```

#### Passo 4 — conferir que está funcionando

```bash
curl -sD - -o /dev/null https://links.seudominio.com/SEU-LINK | grep -iE "x-linkify-edge|location"
```

Primeira chamada responde `X-Linkify-Edge: MISS`; a segunda, `HIT`. Se aparecer
`BYPASS`, o link tem senha, está bloqueado ou não existe — esses nunca são
cacheados, de propósito.

#### Passo 5 — fechar o acesso direto à origem (opcional)

Para ninguém contornar a Cloudflare batendo direto no `origin`:

```bash
wrangler secret put ORIGIN_SECRET
```

No `server` do `origin.seudominio.com` no Nginx, recuse quem não traz o segredo:

```
if ($http_x_edge_secret != "O-MESMO-VALOR") { return 403; }
```

#### Ajustes e limites

| Situação | O que fazer |
|---|---|
| Editei o destino de um link e ele ainda vai para o antigo | é o TTL do cache de borda. O padrão é 60s; espere ou baixe `CACHE_TTL` no `wrangler.toml`. |
| Excluí um link e ele ainda redireciona | mesma coisa — no máximo `CACHE_TTL` segundos. |
| Links nunca mudam e quero mais velocidade | suba `CACHE_TTL` para 300 ou mais. |
| Estatísticas por país pararam | o Worker repassa `CF-IPCountry`; confirme `TRUST_PROXY=true` no `.env`. |
| Links de domínio personalizado quebraram | o Worker envia o host público em `X-Forwarded-Host` e o app lê de lá. Confirme `TRUST_PROXY=true` — sem isso o app ignora o cabeçalho de propósito, para ninguém forjar domínio alheio. |

A lógica de decisão do Worker tem teste automatizado:

```bash
npm run test:worker
```

---

## 3.11 Cloudflare Containers — o app rodando na Cloudflare

Este é o caminho para ter o Linkify **hospedado na Cloudflare**, e não apenas
com a Cloudflare na frente. O app roda em **Cloudflare Containers**, a partir do
mesmo `Dockerfile` que já está no projeto.

### Leia isto antes: o banco de dados

O disco de um container é **efêmero**. Reinicie, faça um deploy, e o que estava
no disco desaparece. Então:

- **SQLite está fora.** Usar `better-sqlite3` aqui significa perder todos os
  links, usuários e configurações a cada reinício.
- **Você precisa de um Postgres**, e ele tem de viver fora do container.

E aqui está o limite honesto deste caminho: **a Cloudflare não tem um banco SQL
que este app consiga usar.** O único é o **D1**, e a documentação da própria
Cloudflare diz que o D1 **não suporta transações**. Este app usa transação em
três lugares, incluindo `server/queries/visit.queries.js`, que roda **em cada
clique** para contabilizar a visita sem que dois acessos simultâneos se
sobrescrevam.

Portar para D1 exigiria escrever um dialeto de banco para o Knex (não existe) e
reescrever a contagem de visitas sem transação. É um projeto à parte, não uma
configuração — e eu não fiz isso.

**O que funciona hoje:** o app na Cloudflare (Containers) + um Postgres
gerenciado de qualquer provedor, com o **Hyperdrive** da Cloudflare na frente
dele para reduzir a latência das conexões. Tudo o que o visitante toca é
Cloudflare; só o banco mora fora.

### Passo 1 — dependências

```bash
npm install -g wrangler
```

```bash
npm install @cloudflare/containers
```

Você também precisa do **Docker rodando na máquina**: o `wrangler` constrói a
imagem localmente antes de enviar.

### Passo 2 — o Postgres

Crie um Postgres onde preferir e anote host, porta, banco, usuário e senha.
Depois rode as migrações da sua máquina, uma vez:

```bash
DB_CLIENT=pg DB_HOST=SEU-HOST DB_PORT=5432 DB_NAME=linkify DB_USER=linkify DB_PASSWORD=SUA-SENHA DB_SSL=true DB_SSL_REJECT_UNAUTHORIZED=false node deploy/migrate.js
```

Deve imprimir `Lote 1 aplicado - 13 migração(ões)`.

### Passo 3 — ajustar a configuração

Abra `worker/wrangler-container.toml` e ajuste:

| Campo | Valor |
|---|---|
| `pattern` / `zone_name` | seu domínio na Cloudflare |
| `DEFAULT_DOMAIN` | o mesmo domínio, sem `https://` |
| `DB_HOST`, `DB_NAME`, `DB_USER` | dados do seu Postgres |

### Passo 4 — segredos

Nunca coloque segredo no `.toml`:

```bash
cd worker && wrangler secret put JWT_SECRET --config wrangler-container.toml
```

```bash
wrangler secret put DB_PASSWORD --config wrangler-container.toml
```

Gere o `JWT_SECRET` com `node deploy/gerar-jwt.js`.

### Passo 5 — publicar

```bash
cd worker && wrangler deploy --config wrangler-container.toml
```

O `wrangler` constrói a imagem, envia para o registro da Cloudflare e publica o
Worker que a serve. O primeiro deploy demora alguns minutos.

### Passo 6 — primeiro acesso

Abra `https://SEU-DOMINIO/create-admin` e crie a conta de administrador. Depois
confira o **diagnóstico** no topo de `/admin/settings`.

### O que esperar

| Assunto | Comportamento |
|---|---|
| Partida a frio | a instância hiberna após 10 minutos sem tráfego; a próxima visita leva alguns segundos. O cache de borda cobre os cliques em links já visitados. |
| Instâncias | uma só, de propósito (`max_instances = 1`). Cada instância abre o próprio pool de conexões; subir isso sem subir o limite do Postgres troca um problema por outro. |
| Cache de borda | redirecionamento para destino externo é cacheado por `CACHE_TTL` segundos. Com a página de espera ligada nada é cacheado — a contagem e os anúncios precisam ser renderizados a cada visita. |
| Redis | não use. `REDIS_ENABLED=false`. |
| `geoip-lite` | deixe `GEOIP_ENABLED=false`. A Cloudflare já entrega o país no cabeçalho, e o app lê de lá. |
| Encerramento | o app trata `SIGTERM` e fecha as conexões antes de sair, então o deploy troca de versão sem cortar requisição. |

---

## 4. Caminho B — Hospedagem compartilhada (cPanel)

### 4.1 Confirme que dá

No cPanel, procure por **"Setup Node.js App"** (em alguns painéis, "Aplicativos
Node.js"). Se existir, segue. Se não existir, abra um ticket perguntando se o
plano suporta aplicações Node.js — sem isso, não há como rodar.

Costumam ter suporte: Hostinger (planos Business e acima), A2 Hosting, Namecheap
(Stellar Business), KingHost, e qualquer painel com CloudLinux.

### 4.2 Enviar os arquivos

O pacote já está pronto em `../linkify-deploy.zip`. Para regerar:

```bash
bash deploy/empacotar.sh
```

No cPanel → **File Manager**:

1. Crie a pasta `linkify` na raiz da conta (`/home/SEU_USUARIO/linkify`) —
   **fora** de `public_html`. O Passenger serve o app a partir dessa pasta; se
   ela ficar dentro de `public_html`, o código-fonte e o `.env` ficam expostos.
2. Envie o `linkify-deploy.zip` para dentro dela.
3. Botão direito → **Extract**.
4. Os arquivos saem numa subpasta `linkify-deploy`. Mova o conteúdo para
   `linkify` e apague a subpasta vazia e o zip.

### 4.3 Criar o banco MySQL

Na hospedagem compartilhada use **MySQL**, não SQLite: o SQLite depende de um
módulo nativo que boa parte dos provedores não consegue compilar.

cPanel → **MySQL Databases**:

1. *Create New Database*: `linkify` → o nome final fica `SEUUSUARIO_linkify`
2. *Add New User*: `linkify` com senha forte → fica `SEUUSUARIO_linkify`
3. *Add User To Database* → marque **ALL PRIVILEGES**

Anote os três valores completos, com o prefixo do usuário.

### 4.4 Criar a aplicação Node.js

cPanel → **Setup Node.js App** → **Create Application**:

| Campo | Valor |
|---|---|
| Node.js version | a mais alta disponível (**20 ou superior**) |
| Application mode | `Production` |
| Application root | `linkify` |
| Application URL | o domínio ou subdomínio do encurtador |
| Application startup file | `app.js` |

Clique em **Create**.

> O arquivo `app.js` existe exatamente para este campo. Ele ajusta o ambiente e
> entrega o controle ao `server/server.js` — o app roda idêntico ao da VPS.

### 4.5 Cadastrar as variáveis de ambiente

Ainda na tela da aplicação, em **Environment variables**, adicione uma por uma.
O mínimo:

| Nome | Valor |
|---|---|
| `JWT_SECRET` | rode `node deploy/gerar-jwt.js` e cole a saída |
| `DEFAULT_DOMAIN` | `links.seudominio.com` (sem `https://`, sem barra final) |
| `SITE_NAME` | `Linkify` |
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `true` |
| `CUSTOM_DOMAIN_USE_HTTPS` | `true` |
| `ENABLE_RATE_LIMIT` | `true` |
| `DB_CLIENT` | `mysql2` |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_NAME` | `SEUUSUARIO_linkify` |
| `DB_USER` | `SEUUSUARIO_linkify` |
| `DB_PASSWORD` | a senha que você criou |
| `DB_POOL_MAX` | `4` |
| `REDIS_ENABLED` | `false` |

Recomendado também, para não perder cadastro público, recuperação de senha e
denúncias:

| Nome | Valor |
|---|---|
| `MAIL_ENABLED` | `true` |
| `MAIL_HOST` | `mail.seudominio.com` (o SMTP do cPanel) |
| `MAIL_PORT` | `465` |
| `MAIL_SECURE` | `true` |
| `MAIL_USER` | `no-reply@seudominio.com` |
| `MAIL_PASSWORD` | a senha da conta de e-mail |
| `MAIL_FROM` | `Linkify <no-reply@seudominio.com>` |
| `REPORT_EMAIL` | seu e-mail |
| `CONTACT_EMAIL` | seu e-mail |

Para liberar cadastro público, acrescente `DISALLOW_REGISTRATION` = `false`.
Para deixar qualquer visitante encurtar sem login, `DISALLOW_ANONYMOUS_LINKS` =
`false`.

`DB_POOL_MAX` baixo (3 a 5) é importante: planos compartilhados limitam conexões
simultâneas no MySQL.

> **Alternativa ao painel:** se preferir, crie um arquivo `.env` em
> `/home/SEU_USUARIO/linkify` com o mesmo conteúdo (parta de
> `.env.production.example`) e deixe as variáveis do painel vazias. O app lê o
> `.env` normalmente. Nesse caso ajuste a permissão para `600` pelo File Manager.

### 4.6 Instalar as dependências

Na tela da aplicação, clique em **Run NPM Install**.

Se o botão falhar, use o **Terminal** do cPanel (ou SSH). O comando que ativa o
ambiente Node da aplicação aparece no topo da tela "Setup Node.js App" — algo
como:

```bash
source /home/SEU_USUARIO/nodevenv/linkify/22/bin/activate && cd /home/SEU_USUARIO/linkify
```

Depois:

```bash
npm install --omit=dev
```

### 4.7 Criar as tabelas

Com o ambiente ativado (comando acima), rode:

```bash
node deploy/migrate.js
```

Deve imprimir `Lote 1 aplicado - 10 migração(ões)`.

Sem acesso a terminal, use o botão **Run JS script** da tela da aplicação e
informe `deploy/migrate.js`.

### 4.8 Reiniciar e testar

Clique em **Restart** na tela da aplicação e abra `https://SEU-DOMINIO/api/v2/health`.
Tem que aparecer `OK`.

### 4.9 Limitações do ambiente compartilhado

| Situação | O que fazer |
|---|---|
| Sem Redis | deixe `REDIS_ENABLED=false`. Nada deixa de funcionar. |
| Limite de memória do plano (o `geoip-lite` carrega a base de IPs na RAM) | peça ao suporte pelo menos 512 MB para o app. Se não der, as estatísticas por país ficam como "Unknown", mas o resto continua. |
| O app "dorme" por inatividade | normal no Passenger: a primeira visita depois da pausa leva alguns segundos. Um monitor gratuito (UptimeRobot) batendo em `/api/v2/health` a cada 5 min resolve. |
| SSL | use o **AutoSSL** / Let's Encrypt do próprio cPanel no domínio da aplicação. |
| Domínios personalizados de usuários | cada domínio precisa ser adicionado como *Addon Domain* apontando para a mesma aplicação, com AutoSSL emitido. Dá trabalho — em VPS é bem mais direto. |

---

## 5. Primeiro acesso: criar o administrador

Com o app no ar, abra `https://SEU-DOMINIO/create-admin`.

Informe e-mail e senha. A conta é criada já como administrador e já verificada —
não depende de e-mail configurado.

> Essa página só responde **enquanto não existir nenhum usuário**. Depois do
> primeiro cadastro ela passa a redirecionar para `/login`. Não há risco de
> alguém criar um segundo admin por ali.

Feito isso:

- `/settings` — sua chave de API, domínios, senha
- `/admin` — usuários, links, domínios, banimentos
- `/admin/settings` — configuração do site (ver seção 5.1)
- `/stats` — estatísticas dos links

### 5.1 Painel de configuração do site

Tudo que costuma exigir mexer no servidor virou tela, em **`/admin/settings`**.
O que você salvar vale na hora, sem reiniciar nada. Campo em branco volta a usar
o padrão do `.env`.

| Aba | O que dá para fazer |
|---|---|
| **Identidade do site** | Nome, slogan da página inicial, descrição para buscadores e cor de destaque. |
| **Domínios** | Domínio principal do site e, separado dele, o domínio padrão dos links encurtados. Também o liga/desliga do https nos links. |
| **Anúncios** | Chave geral e cinco campos de script: inicialização no `<head>`, banner do topo, bloco abaixo do encurtador, bloco da barra lateral e banner do rodapé. |
| **Indexação e SEO** | Liberar ou bloquear buscadores, `robots.txt` próprio, `ads.txt` e scripts de análise (Analytics, GTM, Search Console). |
| **E-mail (SMTP)** | Servidor, porta, usuário, senha e remetente, com botão de enviar um teste real. |
| **Modelos de e-mail** | O texto de cada mensagem que o sistema envia: confirmação de conta, redefinição de senha e troca de e-mail. Assunto, corpo, texto do botão e rodapé comum, com prévia. |
| **Rodapé e termos** | Texto do rodapé, exibir ou não o link dos termos, e o conteúdo da página de termos. |
| **Cadastro e acesso** | Permitir cadastro público e permitir encurtar sem login. |

Sobre os **dois domínios**, que é a dúvida mais comum: o *domínio principal* é
onde o painel responde e é o que entra nos links canônicos e nos
compartilhamentos. O *domínio padrão dos links* é o que monta a URL curta.
Deixando o segundo em branco, ele usa o primeiro. Separar os dois serve para ter
o painel em `app.seudominio.com` e os links curtos em `s.seudominio.com`, por
exemplo. Os dois campos aceitam o endereço colado com `https://` e com barra no
final — o painel limpa antes de salvar, e recusa o que não for um domínio.

#### O domínio dos links é verificado, não acreditado

Esta é a proteção mais importante do painel, e vale entender o que ela faz.

Digitar um domínio no campo não faz o DNS dele apontar para o seu servidor. Se
os dois não combinarem, **todo link do site passa a ser exibido com um endereço
que não abre para ninguém** — e o sintoma ("meu link dá not found") não tem
relação visível com a causa, que está numa tela de configuração.

Por isso o sistema não confia no que está salvo. Ele pergunta:

1. Faz uma requisição a `https://SEU-DOMINIO/api/v2/health` (e, se falhar,
   `http://`). Certificado inválido não reprova: o que se testa aqui é o DNS.
2. Essa rota devolve o cabeçalho `X-Linkify-Install`, com uma identidade
   derivada do seu `JWT_SECRET`. Responder 200 não basta — qualquer servidor do
   mundo responde. O que precisa ser provado é que o domínio chega **aqui**.
3. Se a identidade confere, o domínio passa a ser usado nos links.
   **Se não confere, ou se não houve resposta, o domínio é ignorado em silêncio
   e os links continuam saindo pelo domínio principal, que funciona.**

A verificação roda ao iniciar o servidor, ao salvar a aba Domínios e a cada 10
minutos. Esse último ponto importa: quando o DNS termina de propagar, o domínio
passa a valer sozinho, sem reiniciar nada.

O Diagnóstico no topo da tela mostra em que pé está, e o botão **Verificar**
refaz a checagem na hora.

> Nenhum link é perdido nesse processo. O endereço curto (`/VmGWD6`) é o mesmo;
> o que muda é só o domínio na frente dele. Quando o DNS passar a apontar para
> cá, os links já existentes passam a ser exibidos com o domínio novo — e
> continuam abrindo pelo antigo.

### 5.2 Monetização: redes de anúncio e página de espera

**Como funciona.** O link curto, em vez de redirecionar direto, abre uma página
de espera com os seus anúncios e uma contagem. No fim da contagem aparece o
botão; ao clicar, o destino abre em outra aba e a página de anúncio permanece
aberta, acumulando tempo de exibição.

#### Cadastrar uma rede

1. Vá em **Configurações do site → Redes de anúncio**.
2. Clique em **Adicionar rede** e escolha a sua: AdSense, Adsterra, Monetag,
   PropellerAds ou personalizada. As dicas dos campos mudam conforme a rede.
3. Cole o **script de inicialização** (o que a rede manda pôr no cabeçalho da
   página) e o **código da unidade de anúncio**.
4. Marque as **posições**. Pode marcar várias — a mesma rede aparece em todas.
   As posições da **página de espera** vêm destacadas porque rendem mais.
5. Ligue a chave **Exibir anúncios no site**.

Os códigos ficam guardados e só aparecem ao clicar em **Editar** — não existe
campo de texto aberto que se apague por acidente. Para parar de exibir sem
perder o código, use **Desativar**, nunca Excluir.

Se a rede pedir o `ads.txt`, cole o conteúdo dela na aba **Indexação e SEO**.

#### Ligar a página de espera

Na aba **Página de espera**: ligue a opção, defina os segundos (3 a 60; acima de
10 a desistência cresce muito) e escolha se o destino abre em nova aba.

Nunca passam pela espera, de propósito: robôs de busca e de pré-visualização de
redes sociais, clientes da API, e links protegidos por senha.

> **Aviso sobre o AdSense.** O AdSense proíbe pop-under e exibição forçada de
> anúncio. Usar o AdSense na página de espera coloca sua conta em risco de
> encerramento. Adsterra e Monetag permitem. Esse aviso também aparece no
> formulário quando você escolhe AdSense.

> **Pop-under de verdade não existe mais.** Os navegadores bloqueiam devolver o
> foco à aba de origem. O que o sistema faz — e é o máximo possível hoje — é
> abrir o destino em nova aba e manter a página de anúncio carregada atrás.

#### Diagnóstico: use antes de concluir que algo quebrou

O topo do painel de configurações mostra um **diagnóstico** que responde "está
funcionando?" em português:

- os links apontam para este servidor?
- a página de espera está ativa?
- há rede de anúncio exibindo, e alguma na página de espera?
- o SMTP está configurado (sem ele o cadastro recusa)?
- a indexação está liberada?

Cada problema vem com o que fazer. As falhas mais caras deste tipo de sistema
não dão erro na tela — o link é exibido normalmente e simplesmente não abre —,
então vale conferir aqui primeiro.

### 5.3 Indexação

O projeto vinha com um `robots.txt` fixo contendo `Disallow: /`, que mantinha o
site **inteiro fora do Google**. Agora o arquivo é gerado conforme a
configuração. Para receber tráfego de busca, ligue **Permitir que buscadores
indexem o site**.

Mesmo com a indexação ligada, o painel, as telas de conta e as estatísticas
continuam com `noindex`: não têm conteúdo para ranquear e só gastariam
orçamento de rastreamento. Quem decide isso é o código, não a configuração.

---

## 6. Variáveis de ambiente

A referência completa, comentada, está em `.env.production.example`. As que mais
importam:

| Variável | Obrigatória | Observação |
|---|---|---|
| `JWT_SECRET` | **sim** | em produção o app não sobe sem ela. Trocar o valor desloga todos. |
| `DEFAULT_DOMAIN` | sim, na prática | domínio dos links curtos, sem protocolo e sem barra final |
| `PORT` | não | VPS: a porta do `proxy_pass`. Compartilhada: ignorada, o Passenger escolhe. |
| `DB_CLIENT` | não | `better-sqlite3` (padrão), `pg` ou `mysql2` |
| `TRUST_PROXY` | não | `true` sempre que houver proxy na frente (os dois cenários deste guia) |
| `DISALLOW_REGISTRATION` | não | `true` = só o admin cria contas |
| `DISALLOW_ANONYMOUS_LINKS` | não | `true` = encurtar exige login |
| `MAIL_ENABLED` | não | `false` desliga cadastro público, recuperação de senha e denúncias |
| `ENABLE_RATE_LIMIT` | não | deixe `true` em produção |
| `REDIS_ENABLED` | não | opcional, só ganho de desempenho |

Qualquer variável também aceita a forma `NOME_FILE` apontando para um arquivo com
o valor — útil para segredos em VPS (`JWT_SECRET_FILE=/etc/linkify/jwt`).

---

## 7. Backup

**SQLite** — o banco é um arquivo:

```bash
cp /var/www/linkify/db/data "/var/backups/linkify-$(date +%F).db"
```

**MySQL:**

```bash
mysqldump -u USUARIO -p NOME_DO_BANCO > "linkify-$(date +%F).sql"
```

**PostgreSQL:**

```bash
pg_dump -U kutt kutt > "linkify-$(date +%F).sql"
```

Guarde também o `.env` (ou pelo menos o `JWT_SECRET`) num gerenciador de senhas:
sem ele, todas as sessões caem depois de uma restauração.

Para backup diário automático em VPS, adicione ao cron do root
(`sudo crontab -e`):

```
0 3 * * * cp /var/www/linkify/db/data /var/backups/linkify-$(date +\%F).db
```

---

## 8. Atualizar para uma versão nova

Em VPS:

```bash
cd /var/www/linkify && cp db/data /var/backups/linkify-pre-update.db
```

```bash
git pull && npm ci --omit=dev && node deploy/migrate.js && pm2 restart linkify
```

(com systemd, troque o último comando por `sudo systemctl restart linkify`; com
MySQL ou Postgres, troque o `cp` por `mysqldump`/`pg_dump`)

Em hospedagem compartilhada: envie os arquivos novos (sem sobrescrever `.env`
nem `db/`), clique em **Run NPM Install**, rode `node deploy/migrate.js` e
**Restart**.

Rode as migrações **sempre** depois de atualizar. O `.env` nunca é tocado por uma
atualização.

---

## 9. Problemas comuns

**O app não sobe e o log mostra erro de variável de ambiente**
Falta `JWT_SECRET`. Em produção ele é obrigatório. Gere com
`node deploy/gerar-jwt.js`.

**`Error: Cannot find module 'better-sqlite3'`, ou falha ao compilar**
Típico de hospedagem compartilhada. Troque para MySQL: `DB_CLIENT=mysql2` e o
bloco `DB_*` correspondente (seção 4.3).

**`SQLITE_CANTOPEN` ou `database is locked`**
A pasta `db/` precisa existir e ser gravável pelo usuário que roda o app
(`mkdir -p db && chmod 755 db`). "Locked" indica mais de um processo no mesmo
arquivo: volte para `instances: 1` ou migre para MySQL/Postgres.

**Os links curtos apontam para `localhost:3000`**
`DEFAULT_DOMAIN` não foi ajustado. Corrija (sem `https://`, sem barra final) e
reinicie.

**O link curto abre uma página de "não encontrado"**
Antes de mais nada: abra `/admin/settings` e leia o Diagnóstico no topo. Ele
responde isso diretamente. As três causas, em ordem de frequência:

1. *O domínio dos links não aponta para este servidor.* O sistema detecta e
   contorna sozinho — os links passam a sair pelo domínio principal e voltam a
   abrir. O Diagnóstico mostra qual domínio foi recusado e por quê. A correção
   definitiva é criar o registro DNS; não é preciso mexer em link nenhum.
2. *O endereço foi digitado com diferença de maiúsculas.* `VmGWD6` e `vmgwd6`
   são links diferentes, de propósito: é o que permite 56 bilhões de endereços
   com 6 caracteres em vez de 2 bilhões.
3. *O link expirou ou foi excluído.* Confira em Meus links.

**Os links aparecem com `https://` mas não conectam**
O certificado ainda não foi emitido para esse domínio. Desligue
"Usar https nos links gerados" na aba Domínios até o certificado existir — o
sistema já força `http://` sozinho em `localhost` e em IP, mas não tem como
adivinhar isso num domínio de verdade.

**O botão Verificar do Diagnóstico parece não fazer nada**
Olhe a hora ao lado do título ("Verificado às 14:32:05"): ela muda a cada
clique. Quando nada está errado, o conteúdo recarregado é igual ao anterior, e
a hora é o que mostra que a checagem rodou.

**Todas as visitas aparecem com o mesmo IP, ou o país fica "Unknown"**
`TRUST_PROXY=true` no `.env` e, no Nginx, o bloco `proxy_set_header
X-Forwarded-For` — já presente em `deploy/nginx-linkify.conf`.

**502 Bad Gateway no Nginx**
O app não está rodando ou está em outra porta. Confira `pm2 status` /
`systemctl status linkify` e se `PORT` no `.env` casa com o `proxy_pass`.

**Não recebo e-mail de verificação nem de recuperação de senha**
`MAIL_ENABLED=true` e os `MAIL_*` preenchidos. Para porta 465 use
`MAIL_SECURE=true`; para 587, `false`.

**Não consigo me cadastrar na tela de registro**
`DISALLOW_REGISTRATION` está `true` (o padrão). Ou mude para `false` — o que
exige SMTP configurado — ou crie as contas pelo painel `/admin`.

**A página `/create-admin` redireciona para `/login`**
Já existe um usuário no banco. Entre com ele. Se perdeu o acesso e usa SQLite,
dá para redefinir a senha direto no banco — ou apagar `db/data` e recomeçar
(perde tudo).

**Apaguei um campo no painel, salvei, e o valor antigo voltou**
Isso era um defeito e foi corrigido. A leitura das configurações tratava campo
vazio como "nunca configurado" e devolvia o padrão — 13 campos sofriam disso
(slogan, texto do rodapé, robots.txt, título da página de espera, dados de
SMTP). Agora vazio significa vazio. Se reaparecer, `npm run test:admin`
aponta na hora.

**O link curto é exibido mas dá "not found" ao abrir**
A causa quase sempre é o *domínio padrão dos links*, na aba Domínios: se ele
não for um domínio deste servidor, os links são exibidos com aquele endereço e
não abrem para ninguém. Deixe o campo em branco — assim ele usa o domínio
principal. O diagnóstico no topo do painel aponta isso diretamente.

**O link é exibido com https e não abre em ambiente de teste**
Em `localhost` ou num IP não existe certificado, então um link https não
conecta. O app já força http nesses casos; se ainda aparecer https, desligue
"Usar https nos links gerados" na aba Domínios.

**Cadastrei a rede de anúncio e nada aparece**
Confira três coisas, nesta ordem: a chave **Exibir anúncios no site** está
ligada; a rede está **ativa** (não desativada); e as **posições** marcadas
incluem a página de espera, se é lá que você espera ver o anúncio. Posição do
site e posição da página de espera são diferentes. O diagnóstico avisa quando
há rede ativa mas nenhuma na página de espera.

Em ambiente local várias redes não entregam criativo, porque exigem domínio
aprovado. O que se pode verificar em `localhost` é se o código está sendo
injetado e se os scripts da rede carregam — e isso o `npm run test:fluxo`
verifica.

**A primeira visita depois de um tempo parado demora**
Comportamento do Passenger em hospedagem compartilhada. Veja a seção 4.9.

**Mudei um arquivo `.hbs` e a página continua igual**
Em produção o Express guarda os templates compilados em memória. Alteração em
view só aparece depois de reiniciar o app (`pm2 restart linkify`,
`sudo systemctl restart linkify`, ou **Restart** no cPanel). Isso **não** vale
para o que você muda em `/admin/settings`: configuração vem do banco e passa a
valer na hora.

**Mudei algo em `/admin/settings` e levou alguns segundos para refletir**
Normal. As configurações ficam em cache por 15 segundos, para que cada
redirecionamento de link não precise consultar o banco. Quem salvou vê o efeito
imediato; as outras páginas pegam o valor novo no máximo 15 segundos depois.

**Quero uma opção nova no painel de configuração**
Acrescente o campo em `server/settings.js`, no objeto `FIELDS`, informando
`group`, `type` (`text`, `textarea` ou `boolean`), `label` e `help`. A aba passa
a exibi-lo sozinha — não há formulário para editar à mão.

---

Licença MIT. Projeto original: [thedevs-network/kutt](https://github.com/thedevs-network/kutt).

---

## 10. Relatório de cada link

Em **Meus links > ícone de estatísticas**, cada link tem um relatório por
período (hoje, semana, mês, ano) com:

- **visitas ao longo do tempo** — gráfico de linha;
- **países** — mapa-múndi mais uma tabela com bandeira, nome do país em
  português, número de cliques e porcentagem. As visitas sem país identificado
  aparecem como "Não identificado", no fim da lista;
- **origem do tráfego**, **navegador** e **sistema operacional**.

### De onde vem o país

Em ordem de prioridade:

1. **Cabeçalho do proxy.** Cloudflare (`cf-ipcountry`), Fly.io e balanceadores
   em geral já resolvem o país e mandam pronto. É o caminho mais confiável e
   não custa consulta nenhuma. Com o Worker da seção 3.10 ou os Containers da
   3.11, é isto que acontece.
2. **Base local (geoip-lite).** Só quando `GEOIP_ENABLED=true`. São 108 MB de
   base lida do disco — aceitável numa VPS, pesado em container.
3. **Nada.** Sem proxy e sem geoip, a visita entra como "Não identificado". É o
   que acontece ao testar em `localhost`, e não é defeito.

> Se a tabela mostra tudo como "Não identificado" em produção, a causa quase
> sempre é a 1 e a 2 estarem ambas desligadas. Com Cloudflare na frente, não há
> o que configurar: o cabeçalho chega sozinho.

---

## 11. Modelos de e-mail

Em **`/admin/settings` > Modelos de e-mail** fica o texto de cada mensagem que
o sistema envia:

| Mensagem | Quando é enviada |
|---|---|
| Confirmação de conta | Logo após alguém criar a conta. |
| Redefinição de senha | Quando alguém pede "esqueci minha senha". |
| Troca de e-mail | Para o **novo** endereço, quando alguém troca o e-mail da conta. |

Cada uma tem assunto, mensagem e texto do botão. Há ainda um rodapé comum a
todas.

**A mensagem é texto comum, não HTML.** Linha em branco separa parágrafo. O
HTML final é montado pelo sistema a partir de `server/mail/template-base.html`,
com a sua cor de destaque — então não há como quebrar o layout digitando
errado, e o que você escreve vale igualmente para a versão em texto puro que
acompanha todo e-mail.

Marcadores disponíveis:

| Marcador | Vira |
|---|---|
| `{{site_name}}` | O nome do site, como está na aba Identidade. |
| `{{domain}}` | O domínio principal. |
| `{{link}}` | O endereço da ação (confirmar, redefinir). Também vira o botão. |

Os botões **Ver como fica** abrem a mensagem montada numa aba nova, usando o
mesmo código do envio — não uma cópia. Salve antes de pré-visualizar.

---

## 12. Pixels e conversões

Em **`/admin/settings` > Pixels e conversões**:

| Campo | O que é |
|---|---|
| Ativar rastreamento | Chave geral. Desligada, nenhum pixel carrega. |
| Pixel da Meta — ID | Só os números. Gerenciador de Eventos > Fontes de dados. |
| Meta — token da API de Conversões | Opcional, e é o que mais importa. Veja abaixo. |
| Meta — código de teste | Só enquanto confere em "Testar eventos". **Apague depois.** |
| Google Ads — ID e rótulo | `AW-123456789` e o rótulo da conversão. |
| Google Analytics 4 | `G-XXXXXXXXXX`. |
| TikTok — ID do pixel | Gerenciador de Anúncios > Ativos > Eventos. |

### Por que preencher o token da API de Conversões

O pixel comum roda no navegador do visitante. Bloqueador de anúncios,
proteção contra rastreamento e fechar a aba cedo demais — qualquer um dos três
e o clique **não é contado**. Na prática você perde entre um quarto e metade
das conversões, e nunca descobre: o relatório simplesmente mostra menos.

Com o token preenchido, o evento também sai **do seu servidor direto para a
Meta**, de máquina para máquina. Nenhum bloqueador alcança esse caminho.

Os dois eventos levam o mesmo `event_id`, e é por ele que a Meta percebe que
são o mesmo clique e conta uma vez só. Sem isso, todo clique que passasse pelos
dois caminhos apareceria em dobro e o custo por conversão sairia pela metade
do real.

> O que é enviado ao Meta: o IP e o user-agent de quem clicou, que é o mínimo
> que ela exige para casar o evento. Nenhum e-mail, telefone ou nome sai daqui.

### Onde os pixels disparam

Nas páginas do site e, se a opção estiver ligada, **na página de espera** —
que é onde eles de fato funcionam, porque o visitante fica parado alguns
segundos e o script tem tempo de carregar. Num redirecionamento direto não há
página onde colocá-los.

---

## 13. Conferir o rastreamento antes de publicar

```bash
npm run verificar:rastreio
```

**Por que isto existe.** Testando em `localhost` nenhum clique tem país. O
endereço de quem acessa a própria máquina é `127.0.0.1`, que não pertence a
país nenhum — não há o que consultar. O relatório mostra só "Não identificado",
e fica impossível saber se o rastreamento funciona ou está quebrado.

O comando resolve pelo caminho real: injeta IPs públicos de verdade em
`X-Forwarded-For`, que é exatamente o cabeçalho que nginx, Apache e Cloudflare
preenchem em produção. Saída esperada:

```
O que o banco gravou: {"ao":3,"br":1,"pt":1,"mz":1}

Como aparece no relatório:
  🇦🇴  Angola        3 clique(s)   50%
  🇧🇷  Brasil        1 clique(s)   16.7%
  🇵🇹  Portugal      1 clique(s)   16.7%
  🇲🇿  Moçambique    1 clique(s)   16.7%
```

Saindo assim, sai igual no servidor. O servidor precisa estar rodando e
`TRUST_PROXY=true`.

### De onde vem o país, em ordem

1. **Cabeçalho do proxy** — `cf-ipcountry` (Cloudflare), `x-vercel-ip-country`,
   `fly-client-ip-country`. Mais confiável e não custa consulta nenhuma.
2. **Base local (geoip-lite)** — pelo IP do visitante. Cobre 219 dos 223
   blocos de endereço, incluindo Angola, Moçambique, Brasil e Portugal.
3. **Nada** — aparece como "Não identificado", e a visão geral explica o motivo
   quando *todos* os cliques estão assim.

> Atrás de proxy, `TRUST_PROXY=true` é obrigatório. Sem ele o Express enxerga
> o IP do proxy em vez do visitante, e **todo clique vira "Não identificado"**
> mesmo em produção.
