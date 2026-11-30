/**
 * Configurações editáveis pelo painel do admin.
 *
 * O Kutt original lê tudo de variáveis de ambiente, o que obriga a reiniciar o
 * app (e a ter acesso ao servidor) para mudar o nome do site ou um script de
 * anúncio. Aqui as variáveis de ambiente continuam valendo como PADRÃO, e o que
 * estiver salvo na tabela "settings" sobrepõe.
 *
 * O cache em memória existe porque utils.getShortURL() é síncrono e roda em todo
 * redirecionamento — não dá para consultar o banco ali. O cache é recarregado no
 * boot, a cada requisição HTML (com TTL) e imediatamente depois de salvar.
 */
const env = require("./env");

// grupos exibidos como abas no painel, na ordem em que aparecem
const GROUPS = [
  { id: "identidade", label: "Identidade do site", icon: "zap" },
  { id: "dominios", label: "Domínios", icon: "shuffle" },
  { id: "anuncios", label: "Redes de anúncio", icon: "chart" },
  { id: "monetizacao", label: "Página de espera", icon: "zap" },
  { id: "indexacao", label: "Indexação e SEO", icon: "eye" },
  { id: "pixels", label: "Pixels e conversões", icon: "chart" },
  { id: "email", label: "E-mail (SMTP)", icon: "send" },
  { id: "modelos", label: "Modelos de e-mail", icon: "write" },
  { id: "rodape", label: "Rodapé e páginas legais", icon: "write" },
  { id: "acesso", label: "Cadastro e acesso", icon: "shield" },
];

/**
 * type:
 *   text     - input de uma linha
 *   textarea - bloco de texto (scripts, robots.txt, termos)
 *   boolean  - checkbox
 * env: variável de ambiente usada como padrão quando nada foi salvo
 */
const FIELDS = {
  // ----------------------------------------------------------- identidade ---
  site_name: {
    group: "identidade",
    type: "text",
    label: "Nome do site",
    help: "Aparece no menu, no título das páginas e nos compartilhamentos.",
    env: "SITE_NAME",
  },
  site_tagline: {
    group: "identidade",
    type: "text",
    label: "Slogan",
    help: "Frase curta exibida na página inicial, abaixo do campo de encurtar.",
    default: "Encurte seus links e acompanhe cada clique.",
  },
  site_description: {
    group: "identidade",
    type: "textarea",
    label: "Descrição para buscadores",
    help: "Usada na meta description e nos cartões de compartilhamento. Até 160 caracteres rende melhor no Google.",
    default: "Encurtador de links gratuito, com domínios personalizados, QR Code e estatísticas de acesso.",
  },
  site_theme_color: {
    group: "identidade",
    type: "text",
    label: "Cor de destaque",
    help: "Cor em hexadecimal (ex: #2563eb). Usada no menu lateral e nos botões principais.",
    default: "#2563eb",
  },

  // ------------------------------------------------------------- domínios ---
  main_domain: {
    group: "dominios",
    type: "text",
    // travado: alterar por acidente derruba os links canônicos e os
    // compartilhamentos do site inteiro
    locked: true,
    label: "Domínio principal do site",
    help: "Onde o painel responde, sem https:// e sem barra final. Usado nos links canônicos e nos compartilhamentos.",
    env: "DEFAULT_DOMAIN",
  },
  link_domain: {
    group: "dominios",
    type: "text",
    locked: true,
    label: "Domínio padrão dos links encurtados",
    help: "Precisa ser um domínio SEU, apontado para este servidor. Um domínio de terceiros aqui faz todos os links serem exibidos com aquele endereço — e nenhum deles redireciona. Em branco, usa o domínio principal, que é o mais seguro.",
    default: "",
  },
  force_https: {
    group: "dominios",
    type: "boolean",
    label: "Usar https nos links gerados",
    help: "Ligue depois de ter o certificado SSL emitido. Desligado, os links saem com http.",
    env: "CUSTOM_DOMAIN_USE_HTTPS",
  },

  // ------------------------------------------------------------- anúncios ---
  ads_enabled: {
    group: "anuncios",
    type: "boolean",
    label: "Exibir anúncios no site",
    help: "Chave geral. Desligada, nenhum script de anúncio é carregado — nem os das redes cadastradas abaixo.",
    default: false,
  },

  // ----------------------------------------------- página de espera ---
  interstitial_enabled: {
    group: "monetizacao",
    type: "boolean",
    label: "Ativar página de espera nos links",
    help: "Em vez de levar direto ao destino, o link curto abre uma página com os anúncios e uma contagem. É o que permite monetizar o tráfego dos links.",
    default: false,
  },
  interstitial_seconds: {
    group: "monetizacao",
    type: "text",
    label: "Segundos de espera",
    help: "Quanto tempo o visitante aguarda antes de o botão de continuar aparecer. Entre 3 e 60. Acima de 10 a desistência cresce bastante.",
    default: "7",
  },
  interstitial_title: {
    group: "monetizacao",
    type: "text",
    label: "Título da página de espera",
    help: "Em branco, usa \"Preparando seu link\".",
    default: "",
  },
  interstitial_message: {
    group: "monetizacao",
    type: "textarea",
    label: "Mensagem exibida",
    help: "Texto curto mostrado abaixo do título, durante a contagem.",
    default: "",
  },
  interstitial_open_new_tab: {
    group: "monetizacao",
    type: "boolean",
    label: "Abrir o destino em nova aba",
    help: "Ligado, o destino abre numa aba nova e a página de anúncio continua aberta — mais tempo de exibição. Desligado, a própria aba navega para o destino.",
    default: true,
  },
  interstitial_skip_bots: {
    group: "monetizacao",
    type: "boolean",
    label: "Pular a espera para robôs",
    help: "Buscadores e pré-visualizações de redes sociais recebem o redirecionamento direto. Mantenha ligado: robô não vê anúncio e a espera só prejudicaria o compartilhamento.",
    default: true,
  },

  // ------------------------------------------------------------ indexação ---
  allow_indexing: {
    group: "indexacao",
    type: "boolean",
    label: "Permitir que buscadores indexem o site",
    help: "Desligado, o site sai do Google (robots.txt bloqueia tudo e as páginas ganham noindex). Ligue para receber tráfego de busca. As páginas de redirecionamento e o painel nunca são indexados, independente desta opção.",
    default: false,
  },
  robots_txt: {
    group: "indexacao",
    type: "textarea",
    label: "robots.txt personalizado",
    help: "Deixe em branco para o app gerar sozinho a partir da opção acima. Preenchido, este conteúdo é servido em /robots.txt sem alterações.",
    default: "",
  },
  ads_txt: {
    group: "indexacao",
    type: "textarea",
    label: "ads.txt",
    help: "Servido em /ads.txt. Várias redes de anúncio exigem esse arquivo para liberar a monetização — o conteúdo é fornecido por elas.",
    default: "",
  },
  head_scripts: {
    group: "indexacao",
    type: "textarea",
    label: "Scripts de análise e verificação",
    help: "Google Analytics, GTM, Search Console, Clarity. Cole as tags completas; elas entram no <head> de todas as páginas.",
    default: "",
  },

  // ---------------------------------------------------------------- e-mail ---
  mail_enabled: {
    group: "email",
    type: "boolean",
    label: "Ativar envio de e-mail",
    help: "Desligado, o cadastro público, a recuperação de senha, a troca de e-mail e as denúncias ficam indisponíveis — essas funções dependem de enviar mensagem.",
    env: "MAIL_ENABLED",
  },
  mail_host: {
    group: "email",
    type: "text",
    label: "Servidor SMTP",
    help: "Ex: smtp.seudominio.com, smtp.gmail.com, smtp-relay.brevo.com.",
    env: "MAIL_HOST",
  },
  mail_port: {
    group: "email",
    type: "text",
    label: "Porta",
    help: "465 com SSL, ou 587 com STARTTLS. Em dúvida, use 587.",
    env: "MAIL_PORT",
  },
  mail_secure: {
    group: "email",
    type: "boolean",
    label: "Conexão SSL direta",
    help: "Marque apenas para a porta 465. Na porta 587 deixe desmarcado: a conexão é protegida depois, por STARTTLS.",
    env: "MAIL_SECURE",
  },
  mail_user: {
    group: "email",
    type: "text",
    label: "Usuário",
    help: "Normalmente o endereço de e-mail completo. Em branco, o envio é feito sem autenticação.",
    env: "MAIL_USER",
  },
  mail_password: {
    group: "email",
    type: "password",
    label: "Senha",
    help: "No Gmail não funciona a senha da conta: é preciso gerar uma senha de app. Deixe em branco para manter a senha já salva.",
    env: "MAIL_PASSWORD",
  },
  mail_from: {
    group: "email",
    type: "text",
    label: "Remetente exibido",
    help: 'Ex: Linkify <no-reply@seudominio.com>. Em branco, usa o usuário acima.',
    env: "MAIL_FROM",
  },
  report_email: {
    group: "email",
    type: "text",
    label: "E-mail que recebe denúncias",
    help: "Preenchido, aparece o link Denunciar abuso no site e o formulário passa a funcionar.",
    env: "REPORT_EMAIL",
  },
  contact_email: {
    group: "email",
    type: "text",
    label: "E-mail de contato",
    help: "Exibido no rodapé como Falar com o suporte.",
    env: "CONTACT_EMAIL",
  },

  // ------------------------------------------------ pixels e conversões ---
  /**
   * Rastreamento das plataformas de anúncio.
   *
   * São campos próprios, e não um bloco de script solto, por dois motivos.
   * Primeiro, o identificador precisa ser lido pelo servidor para disparar a
   * conversão pelo lado de lá (a API de Conversões da Meta), o que é
   * impossível se ele estiver enterrado num texto de HTML. Segundo, colar a
   * tag inteira à mão é onde as pessoas erram: falta uma aspa e o pixel nunca
   * carrega, sem aviso nenhum.
   */
  pixel_enabled: {
    group: "pixels",
    type: "boolean",
    label: "Ativar rastreamento de conversões",
    help: "Chave geral. Desligada, nenhum pixel é carregado, mesmo com os identificadores preenchidos.",
    default: "false",
  },
  fb_pixel_id: {
    group: "pixels",
    type: "text",
    label: "Pixel da Meta (Facebook) — ID",
    help: "Só os números, como 1234567890123456. Fica em Gerenciador de Eventos > Fontes de dados.",
    default: "",
  },
  fb_capi_token: {
    group: "pixels",
    type: "password",
    label: "Meta — token da API de Conversões",
    help: "Opcional, mas é o que faz o clique ser contado mesmo com bloqueador de anúncios: o evento sai do servidor, não do navegador. Gere em Gerenciador de Eventos > Configurações > Gerar token de acesso.",
    default: "",
  },
  fb_test_code: {
    group: "pixels",
    type: "text",
    label: "Meta — código de teste",
    help: "Preencha só enquanto estiver conferindo em Testar eventos. Com ele, os eventos aparecem lá na hora e NÃO contam como conversão real. Apague depois.",
    default: "",
  },
  google_ads_id: {
    group: "pixels",
    type: "text",
    label: "Google Ads — ID de conversão",
    help: "No formato AW-123456789.",
    default: "",
  },
  google_ads_label: {
    group: "pixels",
    type: "text",
    label: "Google Ads — rótulo da conversão",
    help: "A segunda parte do identificador da conversão, depois da barra. Em branco, só a visita é registrada.",
    default: "",
  },
  ga4_id: {
    group: "pixels",
    type: "text",
    label: "Google Analytics 4 — ID de medição",
    help: "No formato G-XXXXXXXXXX.",
    default: "",
  },
  tiktok_pixel_id: {
    group: "pixels",
    type: "text",
    label: "TikTok — ID do pixel",
    help: "Em Gerenciador de Anúncios > Ativos > Eventos.",
    default: "",
  },
  pixel_on_interstitial: {
    group: "pixels",
    type: "boolean",
    label: "Disparar também na página de espera",
    help: "Recomendado: é a página onde o visitante fica parado alguns segundos, então o pixel tem tempo de carregar. Desligado, só as páginas do site disparam.",
    default: "true",
  },

  // -------------------------------------------------- modelos de e-mail ---
  /**
   * O texto de cada e-mail que o sistema envia.
   *
   * Antes isso vivia dentro de três arquivos HTML de ~500 linhas cada, com as
   * frases cravadas no meio das tabelas: mudar uma palavra exigia editar HTML
   * no servidor. O painel tinha como configurar o SMTP mas não o que seria
   * enviado por ele.
   *
   * O corpo é texto comum. Linha em branco separa parágrafo, e os marcadores
   * {{site_name}}, {{domain}} e {{link}} são trocados no envio. O HTML é
   * montado pelo sistema a partir de template-base.html, então não há como
   * quebrar o layout do e-mail digitando errado.
   */
  mail_verify_subject: {
    group: "modelos",
    type: "text",
    label: "Confirmação de conta — assunto",
    help: "Assunto do e-mail enviado logo após alguém criar a conta.",
    default: "Confirme sua conta no {{site_name}}",  },
  mail_verify_body: {
    group: "modelos",
    type: "textarea",
    label: "Confirmação de conta — mensagem",
    help: "Marcadores disponíveis: {{site_name}}, {{domain}} e {{link}} (o endereço de confirmação). O botão é adicionado automaticamente abaixo do texto.",
    default: "Obrigado por criar sua conta no {{site_name}}.\n\nFalta um passo: confirme seu e-mail pelo botão abaixo. O link vale por 48 horas.",  },
  mail_verify_button: {
    group: "modelos",
    type: "text",
    label: "Confirmação de conta — texto do botão",
    default: "Confirmar meu e-mail",  },

  mail_reset_subject: {
    group: "modelos",
    type: "text",
    label: "Redefinir senha — assunto",
    default: "Redefinição de senha",  },
  mail_reset_body: {
    group: "modelos",
    type: "textarea",
    label: "Redefinir senha — mensagem",
    help: "Convém manter a frase que diz para ignorar a mensagem: é o que evita susto em quem não pediu a troca.",
    default: "Recebemos um pedido para redefinir a senha da sua conta no {{site_name}}.\n\nUse o botão abaixo para escolher uma nova senha.\n\nSe não foi você quem pediu, ignore esta mensagem: sua senha continua a mesma.",  },
  mail_reset_button: {
    group: "modelos",
    type: "text",
    label: "Redefinir senha — texto do botão",
    default: "Criar nova senha",  },

  mail_change_subject: {
    group: "modelos",
    type: "text",
    label: "Troca de e-mail — assunto",
    default: "Confirme seu novo e-mail",  },
  mail_change_body: {
    group: "modelos",
    type: "textarea",
    label: "Troca de e-mail — mensagem",
    help: "Enviado para o NOVO endereço quando alguém troca o e-mail da conta.",
    default: "Você pediu para alterar o e-mail da sua conta no {{site_name}}.\n\nConfirme este endereço pelo botão abaixo. Até a confirmação, o e-mail antigo continua valendo.",  },
  mail_change_button: {
    group: "modelos",
    type: "text",
    label: "Troca de e-mail — texto do botão",
    default: "Confirmar novo e-mail",  },

  mail_footer: {
    group: "modelos",
    type: "textarea",
    label: "Rodapé de todos os e-mails",
    help: "Aparece no fim de qualquer mensagem enviada pelo sistema.",
    default: "Você recebeu este e-mail porque existe uma conta no {{site_name}} associada a este endereço.\n\n{{site_name}} — https://{{domain}}",  },

  // --------------------------------------------------------------- rodapé ---
  footer_text: {
    group: "rodape",
    type: "text",
    label: "Texto do rodapé",
    help: "Ex: © 2026 Linkify. Todos os direitos reservados. Deixe em branco para não exibir.",
    default: "",
  },
  footer_show_terms: {
    group: "rodape",
    type: "boolean",
    label: "Exibir links das páginas legais no rodapé",
    help: "Mostra Termos de uso, Privacidade e Cookies no rodapé. As três páginas continuam acessíveis mesmo com os links escondidos.",
    default: true,
  },
  terms_content: {
    group: "rodape",
    type: "textarea",
    label: "Termos de uso",
    help: "Um parágrafo por linha em branco. Vazio usa o texto padrão, que já cobre uso proibido, isenção de garantia e links de terceiros.",
    default: "",
  },
  privacy_content: {
    group: "rodape",
    type: "textarea",
    label: "Política de privacidade",
    help: "Vazio usa o texto padrão, que descreve os dados coletados em cada clique. Google AdSense e a maioria das redes exigem esta página para aprovar o site.",
    default: "",
  },
  cookies_content: {
    group: "rodape",
    type: "textarea",
    label: "Política de cookies",
    help: "Vazio usa o texto padrão, que lista o cookie de sessão e explica os cookies de anúncio. Obrigatória para visitantes da União Europeia.",
    default: "",
  },
  cookie_banner_enabled: {
    group: "rodape",
    type: "boolean",
    label: "Exibir aviso de cookies",
    help: "Faixa no rodapé com o aviso e link para a política. Necessária se você exibe anúncios ou atende visitantes da UE.",
    default: false,
  },
  cookie_banner_text: {
    group: "rodape",
    type: "text",
    label: "Texto do aviso de cookies",
    help: "Em branco, usa o texto padrão.",
    default: "",
  },

  // --------------------------------------------------------------- acesso ---
  allow_registration: {
    group: "acesso",
    type: "boolean",
    label: "Permitir cadastro público",
    help: "Qualquer visitante cria conta. Exige SMTP configurado, porque o cadastro depende do e-mail de verificação.",
    default: false,
  },
  allow_anonymous_links: {
    group: "acesso",
    type: "boolean",
    label: "Permitir encurtar sem login",
    help: "Visitante encurta sem criar conta. Aumenta o tráfego — e o volume de abuso. Mantenha o limite por IP ligado se usar isso.",
    default: false,
  },
};

// cache síncrono: chave -> valor cru (string) vindo do banco
let cache = Object.create(null);
let loadedAt = 0;
const TTL = 15_000;

function fallback(key) {
  const field = FIELDS[key];
  if (!field) return undefined;
  if (field.env && env[field.env] !== undefined) return env[field.env];
  return field.default;
}

function coerce(key, raw) {
  const field = FIELDS[key];
  if (field?.type === "boolean") return raw === "true" || raw === true;
  return raw;
}

/**
 * Leitura síncrona. Vale em qualquer ponto do código, inclusive no caminho do
 * redirecionamento. Cai no valor da variável de ambiente (ou no padrão do
 * catálogo) quando nada foi salvo.
 */
function get(key) {
  const raw = cache[key];

  /**
   * Três situações distintas, que antes eram tratadas como uma só:
   *
   *   sem linha no banco  -> nunca foi configurado -> usa o padrão
   *   linha com ""        -> o admin APAGOU de propósito -> respeita o vazio
   *   linha com valor     -> usa o valor
   *
   * A versão anterior devolvia o padrão também para a linha vazia. O efeito era
   * este: apagar um campo no painel e salvar gravava "" no banco, mas a tela
   * recarregava mostrando o padrão — parecia que o salvamento não funcionou e
   * que o valor "voltava sozinho". Era impossível esvaziar qualquer campo que
   * tivesse padrão (slogan, texto do rodapé, robots.txt, título da espera...).
   */
  if (raw === undefined || raw === null) return fallback(key);

  if (raw === "") return FIELDS[key]?.type === "boolean" ? false : "";

  return coerce(key, raw);
}

/** Todos os valores já resolvidos, para jogar no res.locals de uma vez. */
function all() {
  const out = {};
  for (const key in FIELDS) out[key] = get(key);
  return out;
}

async function load(force) {
  if (!force && Date.now() - loadedAt < TTL) return;
  // require aqui dentro, e não no topo, para não criar ciclo:
  // utils -> settings -> queries -> utils
  const query = require("./queries/setting.queries");
  try {
    cache = await query.getAll();
    loadedAt = Date.now();
  } catch (error) {
    // banco sem a tabela ainda (primeira migração) não deve derrubar o app:
    // seguimos com as variáveis de ambiente
    loadedAt = Date.now();
  }
}

async function save(values) {
  const query = require("./queries/setting.queries");
  const clean = {};

  for (const key in values) {
    if (!(key in FIELDS)) continue;
    const field = FIELDS[key];

    if (field.type === "boolean") {
      clean[key] = values[key] ? "true" : "false";
      continue;
    }

    const texto = String(values[key] ?? "").trim();

    // Campo de senha em branco significa "não mexer", não "apagar". A tela
    // nunca devolve a senha salva, então um envio normal do formulário traz o
    // campo vazio — gravá-lo apagaria a senha a cada salvamento.
    if (field.type === "password" && !texto) continue;

    clean[key] = texto;
  }

  await query.setMany(clean);
  await load(true);
  return clean;
}

/** Campos de um grupo, na ordem do catálogo, já com o valor atual. */
function fieldsOf(groupId) {
  return Object.keys(FIELDS)
    .filter(key => FIELDS[key].group === groupId)
    .map(key => {
      const field = FIELDS[key];
      const is_password = field.type === "password";
      return {
        key,
        ...field,
        // senha nunca volta para a tela: o campo fica vazio e, se a pessoa não
        // digitar nada, o valor salvo é preservado no save()
        value: is_password ? "" : get(key),
        has_value: is_password ? !!get(key) : undefined,
        is_locked: !!field.locked,
        is_boolean: field.type === "boolean",
        is_textarea: field.type === "textarea",
        is_password,
        is_text: field.type === "text",
      };
    });
}

module.exports = {
  FIELDS,
  GROUPS,
  all,
  fieldsOf,
  get,
  load,
  save,
};
