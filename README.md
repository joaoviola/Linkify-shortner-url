# Linkify

Encurtador de links auto-hospedado, em português, com painel de configuração,
monetização por anúncios e estatísticas de acesso por país.

Feito para rodar no seu próprio servidor: VPS, hospedagem compartilhada com
Node.js (cPanel), Docker ou Cloudflare Containers. Sem serviço externo
obrigatório, sem mensalidade, sem limite de cliques.

---

## O que faz

**Links**

- Encurta com endereço aleatório ou personalizado
- Senha, descrição e expiração automática por link
- QR Code de cada link, gerado no navegador
- Domínios próprios por usuário
- Endereços únicos garantidos por índice no banco, não só por checagem
- Avisa quando o mesmo destino já tem outro link, sem impedir a criação

**Estatísticas**

- Cliques por dia, semana, mês e ano
- **País de cada clique**, com nome por extenso e bandeira
- Navegador, sistema operacional e site de origem
- **A tela acompanha os cliques sozinha**, sem recarregar
- Visão geral somando todos os links da conta

**Monetização**

- Página de espera entre o clique e o destino, com contagem regressiva
- Gerenciador de redes de anúncio (AdSense, Adsterra, Monetag, PropellerAds
  ou código próprio), com ativar, editar e excluir
- Seis posições de anúncio, duas delas na página de espera
- Pixels de conversão: Meta, Google Ads, GA4 e TikTok
- **API de Conversões da Meta** pelo lado do servidor, que continua contando
  mesmo com bloqueador de anúncios no navegador

**Administração**

- Painel de configuração do site inteiro, sem mexer no servidor
- Usuários, links, domínios e banimentos
- SMTP configurável pela tela, com envio de teste
- Modelos de e-mail editáveis (confirmação de conta, redefinição de senha,
  troca de e-mail), com prévia
- `robots.txt`, `ads.txt` e `sitemap.xml` conforme a configuração
- Dados estruturados (JSON-LD) nas páginas públicas

**Outros**

- API REST com chave por usuário
- Cadastro público e links anônimos, ambos opcionais
- Um usuário nunca enxerga os dados de outro — com teste automatizado provando

---

## Requisitos

- Node.js 20 ou superior
- SQLite (padrão, nada a instalar), PostgreSQL ou MySQL/MariaDB

---

## Instalação local

```bash
git clone https://github.com/joaoviola/Linkify-shortner-url.git
cd Linkify-shortner-url
npm install
cp .example.env .env
```

Gere a chave de assinatura das sessões e coloque no `.env`:

```bash
node deploy/gerar-jwt.js
```

Crie as tabelas e suba:

```bash
npx knex migrate:latest
npm start
```

Abra `http://localhost:3000/create-admin` e crie o administrador. Essa página
só funciona enquanto não existir nenhum — depois disso, responde 404.

---

## Colocar no ar

O passo a passo completo está em **[DEPLOY.md](DEPLOY.md)**, com quatro
caminhos:

| Caminho | Quando usar |
|---|---|
| **VPS** (seção 3) | Controle total. Inclui nginx, HTTPS, pm2 e systemd. |
| **Cloudflare Worker** (3.10) | Cache de borda na frente de um servidor que você já tem. |
| **Cloudflare Containers** (3.11) | O app rodando na Cloudflare. Exige Postgres externo. |
| **Hospedagem compartilhada** (seção 4) | cPanel/Plesk com Node.js e MySQL. |

Para gerar o pacote de upload (sem `node_modules`, sem `.env`, sem o banco):

```bash
bash deploy/empacotar.sh
```

---

## Conferir o rastreamento antes de publicar

```bash
npm run verificar:rastreio
```

**Leia isto se o relatório mostra só "Não identificado".** Testando em
`localhost` nenhum clique tem país — o endereço `127.0.0.1` não pertence a
país nenhum, não há o que consultar. Não é defeito.

O comando acima confere pelo caminho real: injeta IPs públicos de verdade em
`X-Forwarded-For`, que é o cabeçalho que nginx, Apache e Cloudflare preenchem
em produção. Saída esperada:

```
O que o banco gravou: {"ao":3,"br":1,"pt":1,"mz":1}

Como aparece no relatório:
  🇦🇴  Angola        3 clique(s)   50%
  🇧🇷  Brasil        1 clique(s)   16.7%
  🇵🇹  Portugal      1 clique(s)   16.7%
  🇲🇿  Moçambique    1 clique(s)   16.7%
```

Saindo assim, sai igual no servidor.

> **Atrás de proxy, `TRUST_PROXY=true` é obrigatório.** Sem ele o Express
> enxerga o IP do proxy em vez do visitante, e todo clique vira
> "Não identificado" mesmo em produção.

---

## Configuração

Quase tudo se configura em **`/admin/settings`**, e vale na hora, sem
reiniciar:

| Aba | O que ajusta |
|---|---|
| Identidade do site | Nome, slogan, descrição e cor de destaque |
| Domínios | Domínio do painel e domínio dos links, separados |
| Redes de anúncio | Adicionar, editar, ativar e excluir cada rede |
| Página de espera | Ligar, tempo de contagem, título e mensagem |
| Indexação e SEO | Buscadores, `robots.txt`, `ads.txt`, scripts de análise |
| Pixels e conversões | Meta, Google Ads, GA4, TikTok e API de Conversões |
| E-mail (SMTP) | Servidor, porta, credenciais e envio de teste |
| Modelos de e-mail | O texto de cada mensagem enviada, com prévia |
| Rodapé e páginas legais | Termos, privacidade, cookies e aviso de cookies |
| Cadastro e acesso | Cadastro público e links sem conta |

O que fica no `.env` é só o que o app precisa antes de abrir o banco:
`JWT_SECRET`, `DEFAULT_DOMAIN`, `PORT` e o bloco `DB_*`. A lista completa está
na seção 6 do [DEPLOY.md](DEPLOY.md).

---

## Testes

```bash
npm test
```

São 219 verificações contra um servidor rodando, divididas em dez suítes:

| Suíte | O que prova |
|---|---|
| `worker` | O Worker de borda não cacheia o que não deve |
| `seo` | Dados estruturados, canonical e meta tags |
| `telas` | Cadastro de ponta a ponta, sessão, tempo real e origem |
| `pixels` | Tags disparam, token não vaza, desligado não carrega nada |
| `dominio` | Domínio errado não derruba os links |
| `email` | Modelos editáveis, prévia e escape |
| `relatorio` | País com nome e bandeira, em todos os períodos |
| `admin` | Salvar, apagar e desmarcar persistem de verdade |
| `fluxo` | Criar link, abrir, página de espera, redirecionar |
| `isolamento` | Um usuário não alcança os dados de outro |

Suítes avulsas: `npm run test:telas`, `test:pixels`, `test:relatorio`,
`test:admin`, `test:dominio`, `test:email`, `test:fluxo`, `test:isolamento`,
`test:seo`, `test:worker`.

---

## Como o projeto está organizado

```
server/
  app.js            Express: middlewares, rotas, tratamento de erro
  server.js         processo de longa duração: cron, listen, SIGTERM
  settings.js       configurações do painel, com cache de 15s
  pixels.js         Meta, Google, TikTok e API de Conversões
  dominio.js        verifica se o domínio dos links aponta para cá
  i18n/             textos em português e inglês
  handlers/         o que cada rota faz
  queries/          acesso ao banco (Knex)
  views/            templates Handlebars
  migrations/       evolução do schema
static/             CSS, scripts e imagens servidos ao navegador
scripts/            geração das imagens da marca, verificação de rastreio
deploy/             empacotar, migrar, nginx, systemd, pm2
worker/             Cloudflare Worker e Containers
test/               as dez suítes
```

---

## Origem

Começou como fork do [Kutt](https://github.com/thedevs-network/kutt)
(MIT). Daí para cá ganhou painel de configuração, monetização, página de
espera, pixels de conversão, relatório de país, interface em português e a
bateria de testes acima.

Correções que voltaram ao comportamento original do Kutt estão marcadas nos
comentários do código, com o motivo.

---

## Licença

MIT. Veja [LICENSE](LICENSE).
