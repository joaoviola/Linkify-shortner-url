/**
 * Dois idiomas: português e inglês.
 *
 * Os textos ficam aqui, num objeto por idioma, e não espalhados pelos
 * templates. A tradução é resolvida na renderização pelo helper {{t}}.
 *
 * O idioma vem, nesta ordem:
 *   1. cookie "idioma", gravado quando a pessoa troca no rodapé
 *   2. cabeçalho Accept-Language do navegador
 *   3. português
 *
 * Chave sem tradução devolve a própria chave em vez de vazio: assim um texto
 * esquecido aparece na tela como "painel.titulo" e é encontrado na hora,
 * em vez de deixar um buraco silencioso no layout.
 */

const IDIOMAS = ["pt", "en"];
const PADRAO = "pt";

const TEXTOS = {
  pt: {
    // ------------------------------------------------------------ geral ---
    "idioma.nome": "Português",
    "idioma.outro": "English",
    "idioma.trocar": "Mudar idioma",

    "nav.termos": "Termos",
    "nav.entrar": "Entrar",
    "nav.criar_conta": "Criar conta",

    "rodape.direitos": "Todos os direitos reservados.",
    "rodape.termos": "Termos de uso",
    "rodape.privacidade": "Privacidade",
    "rodape.cookies": "Cookies",

    // ------------------------------------------------------------- home ---
    "home.selo": "Encurtador & Analytics",
    "home.titulo": "Encurte seus links e acompanhe cada clique.",
    "home.subtitulo": "Encurtador de links gratuito, com domínios personalizados, QR Code e estatísticas de acesso.",
    "home.criar_gratis": "Criar conta grátis",
    "home.ja_tenho": "Já tenho conta",

    "home.f1.titulo": "Estatísticas de cada clique",
    "home.f1.texto": "Veja quantas pessoas abriram seu link, de qual país vieram, em qual navegador e por qual site chegaram.",
    "home.f2.titulo": "Endereço personalizado",
    "home.f2.texto": "Escolha o final do link em vez de aceitar um código aleatório, e use seu próprio domínio se quiser.",
    "home.f3.titulo": "QR Code na hora",
    "home.f3.texto": "Todo link encurtado vira um QR Code pronto para imprimir ou colocar num material impresso.",
    "home.f4.titulo": "Senha e prazo de validade",
    "home.f4.texto": "Proteja o destino com senha e defina quando o link deve parar de funcionar sozinho.",

    "home.faq.titulo": "Perguntas frequentes",
    "home.faq.p1": "Encurtar link é gratuito?",
    "home.faq.r1": "Sim. Você pode criar links curtos, gerar QR Codes e acompanhar estatísticas básicas gratuitamente.",
    "home.faq.p2": "O link encurtado expira?",
    "home.faq.r2": "Não por padrão. Seus links continuam ativos pelo tempo que precisar, a menos que você defina um prazo de validade.",
    "home.faq.p3": "Consigo escolher o final do link?",
    "home.faq.r3": "Sim. Nas opções avançadas, você pode personalizar o apelido final do endereço para deixá-lo fácil de lembrar.",
    "home.faq.p4": "Dá para ver quantas pessoas clicaram?",
    "home.faq.r4": "Sim. O painel exibe o total de cliques, acessos dos últimos 7 dias, países, navegadores e sites de origem.",
    "home.faq.p5": "Posso usar meu próprio domínio?",
    "home.faq.r5": "Sim. Na aba Meus domínios do painel, você pode conectar um domínio próprio apontando seu DNS.",
    "home.faq.p6": "O link curto tem QR Code?",
    "home.faq.r6": "Todo link encurtado gera automaticamente um QR Code pronto para baixar e compartilhar.",
    "home.faq.p7": "Posso proteger o link com senha?",
    "home.faq.r7": "Sim. Ao criar ou editar um link, você pode definir uma senha para restringir quem acessa o destino.",

    "home.cta.titulo": "Comece agora, de graça",
    "home.cta.texto": "Criar conta leva menos de um minuto e não custa nada.",
    "home.cta.botao": "Criar minha conta",

    // ------------------------------------------------------------ login ---
    "login.voltar": "Voltar para o início",
    "login.titulo": "Entrar na sua conta",
    "login.subtitulo": "Acesse seus links encurtados, QR Codes e estatísticas.",
    "login.email": "E-mail",
    "login.senha": "Senha",
    "login.esqueci": "Esqueci minha senha",
    "login.senha_placeholder": "Digite sua senha",
    "login.manter": "Manter sessão conectada",
    "login.entrar": "Entrar na conta",
    "login.sem_conta": "Ainda não tem conta?",
    "login.criar": "Criar conta grátis",
    "login.mostrar_senha": "Mostrar senha",
    "login.ocultar_senha": "Ocultar senha",
    "login.marca.titulo": "Controle total sobre cada link compartilhado.",
    "login.marca.texto": "Acompanhe cliques em tempo real, gere QR Codes instantâneos e gerencie domínios personalizados em um só lugar.",
    "login.marca.campanha": "Campanha de lançamento",
    "login.marca.cliques": "cliques",

    // --------------------------------------------------------- cadastro ---
    "cadastro.titulo": "Criar conta grátis",
    "cadastro.subtitulo": "Leva menos de um minuto e não custa nada.",
    "cadastro.nome": "Nome completo",
    "cadastro.email": "E-mail",
    "cadastro.senha": "Criar senha",
    "cadastro.senha_placeholder": "Mínimo de 8 caracteres",
    "cadastro.dica": "Use letras e números para maior segurança.",
    "cadastro.concordo": "Concordo com os",
    "cadastro.e_a": "e a",
    "cadastro.botao": "Criar minha conta",
    "cadastro.ja_tem": "Já tem uma conta?",
    "cadastro.entrar": "Entrar",
    "cadastro.indisponivel": "O cadastro está temporariamente indisponível: o envio de e-mail não está configurado, e a confirmação da conta depende dele.",
    "cadastro.marca.titulo": "Comece gratuitamente em menos de um minuto.",
    "cadastro.marca.texto": "Crie links curtos com endereço personalizado, QR Code automático e proteção por senha.",
    "cadastro.marca.b1": "Domínios personalizados e apelidos livres",
    "cadastro.marca.b2": "QR Code pronto para download em cada link",
    "cadastro.marca.b3": "Estatísticas por país, navegador e origem",

    // ----------------------------------------------------------- painel ---
    "painel.titulo": "Meu painel",
    "painel.links_criados": "Links criados",
    "painel.cliques_total": "Cliques no total",
    "painel.cliques_semana": "Cliques em 7 dias",
    "painel.mais_acessado": "Link mais acessado",
    "painel.cliques": "cliques",
    "painel.sem_cliques": "nenhum clique ainda",
    "painel.cole_link": "Cole aqui o seu link longo",
    "painel.encurtar": "Encurtar link",
    "painel.avancadas": "Mostrar opções avançadas",
    "painel.apelido": "Apelido personalizado",
    "painel.apelido_placeholder": "ex: meu-curso",
    "painel.senha": "Senha (opcional)",
    "painel.senha_placeholder": "Proteger destino",
    "painel.expira": "Expira em",
    "painel.recentes": "Links encurtados recentemente",
    "painel.buscar": "Buscar...",
    "painel.url_original": "URL original",
    "painel.criado_em": "Criado em",
    "painel.link_curto": "Link curto",
    "painel.acoes": "Ações",
    "painel.copiar": "Copiar link curto",
    "painel.ver_stats": "Ver estatísticas",
    "painel.ver_qr": "Ver QR Code",
    "painel.editar": "Editar link",
    "painel.excluir": "Excluir link",
    "painel.vazio": "Você ainda não encurtou nenhum link.",

    // ------------------------------------------------------- menu lateral ---
    "menu.principal": "Menu principal",
    "menu.links": "Links",
    "menu.encurtar": "Encurtar link",
    "menu.meus_links": "Meus links",
    "menu.meus_dominios": "Meus domínios",
    "menu.conta": "Conta",
    "menu.configuracoes": "Configurações",
    "menu.chave_api": "Chave de API",
    "menu.administracao": "Administração",
    "menu.todos_links": "Todos os links",
    "menu.usuarios": "Usuários",
    "menu.dominios": "Domínios",
    "menu.config_site": "Configurações do site",
    "menu.sair": "Sair",

    // ------------------------------------------------------- tempo real ---
    "live.atualizado": "Atualizado agora",
    "live.ao_vivo": "Ao vivo",
  },

  en: {
    "idioma.nome": "English",
    "idioma.outro": "Português",
    "idioma.trocar": "Change language",

    "nav.termos": "Terms",
    "nav.entrar": "Sign in",
    "nav.criar_conta": "Sign up",

    "rodape.direitos": "All rights reserved.",
    "rodape.termos": "Terms of use",
    "rodape.privacidade": "Privacy",
    "rodape.cookies": "Cookies",

    "home.selo": "Shortener & Analytics",
    "home.titulo": "Shorten your links and track every click.",
    "home.subtitulo": "Free link shortener with custom domains, QR Codes and access statistics.",
    "home.criar_gratis": "Create a free account",
    "home.ja_tenho": "I already have an account",

    "home.f1.titulo": "Statistics for every click",
    "home.f1.texto": "See how many people opened your link, which country they came from, which browser they used and which site referred them.",
    "home.f2.titulo": "Custom address",
    "home.f2.texto": "Pick the ending of the link instead of accepting a random code, and use your own domain if you want.",
    "home.f3.titulo": "Instant QR Code",
    "home.f3.texto": "Every shortened link becomes a QR Code ready to print or add to any printed material.",
    "home.f4.titulo": "Password and expiry date",
    "home.f4.texto": "Protect the destination with a password and set when the link should stop working on its own.",

    "home.faq.titulo": "Frequently asked questions",
    "home.faq.p1": "Is shortening links free?",
    "home.faq.r1": "Yes. You can create short links, generate QR Codes and follow basic statistics for free.",
    "home.faq.p2": "Does the shortened link expire?",
    "home.faq.r2": "Not by default. Your links stay active for as long as you need, unless you set an expiry date.",
    "home.faq.p3": "Can I choose the ending of the link?",
    "home.faq.r3": "Yes. Under advanced options you can customise the final alias of the address to make it easy to remember.",
    "home.faq.p4": "Can I see how many people clicked?",
    "home.faq.r4": "Yes. The dashboard shows total clicks, visits in the last 7 days, countries, browsers and referring sites.",
    "home.faq.p5": "Can I use my own domain?",
    "home.faq.r5": "Yes. Under My domains in the dashboard you can connect your own domain by pointing its DNS.",
    "home.faq.p6": "Does the short link have a QR Code?",
    "home.faq.r6": "Every shortened link automatically generates a QR Code ready to download and share.",
    "home.faq.p7": "Can I protect the link with a password?",
    "home.faq.r7": "Yes. When creating or editing a link you can set a password to restrict who reaches the destination.",

    "home.cta.titulo": "Start now, for free",
    "home.cta.texto": "Creating an account takes less than a minute and costs nothing.",
    "home.cta.botao": "Create my account",

    "login.voltar": "Back to home",
    "login.titulo": "Sign in to your account",
    "login.subtitulo": "Access your shortened links, QR Codes and statistics.",
    "login.email": "Email",
    "login.senha": "Password",
    "login.esqueci": "I forgot my password",
    "login.senha_placeholder": "Enter your password",
    "login.manter": "Keep me signed in",
    "login.entrar": "Sign in",
    "login.sem_conta": "Don't have an account yet?",
    "login.criar": "Create a free account",
    "login.mostrar_senha": "Show password",
    "login.ocultar_senha": "Hide password",
    "login.marca.titulo": "Full control over every link you share.",
    "login.marca.texto": "Track clicks in real time, generate instant QR Codes and manage custom domains in one place.",
    "login.marca.campanha": "Launch campaign",
    "login.marca.cliques": "clicks",

    "cadastro.titulo": "Create a free account",
    "cadastro.subtitulo": "It takes less than a minute and costs nothing.",
    "cadastro.nome": "Full name",
    "cadastro.email": "Email",
    "cadastro.senha": "Create a password",
    "cadastro.senha_placeholder": "At least 8 characters",
    "cadastro.dica": "Use letters and numbers for more security.",
    "cadastro.concordo": "I agree to the",
    "cadastro.e_a": "and the",
    "cadastro.botao": "Create my account",
    "cadastro.ja_tem": "Already have an account?",
    "cadastro.entrar": "Sign in",
    "cadastro.indisponivel": "Sign-up is temporarily unavailable: email delivery is not configured, and account confirmation depends on it.",
    "cadastro.marca.titulo": "Get started free in under a minute.",
    "cadastro.marca.texto": "Create short links with a custom address, automatic QR Code and password protection.",
    "cadastro.marca.b1": "Custom domains and free aliases",
    "cadastro.marca.b2": "QR Code ready to download on every link",
    "cadastro.marca.b3": "Statistics by country, browser and referrer",

    "painel.titulo": "My dashboard",
    "painel.links_criados": "Links created",
    "painel.cliques_total": "Total clicks",
    "painel.cliques_semana": "Clicks in 7 days",
    "painel.mais_acessado": "Most visited link",
    "painel.cliques": "clicks",
    "painel.sem_cliques": "no clicks yet",
    "painel.cole_link": "Paste your long link here",
    "painel.encurtar": "Shorten link",
    "painel.avancadas": "Show advanced options",
    "painel.apelido": "Custom alias",
    "painel.apelido_placeholder": "e.g. my-course",
    "painel.senha": "Password (optional)",
    "painel.senha_placeholder": "Protect destination",
    "painel.expira": "Expires on",
    "painel.recentes": "Recently shortened links",
    "painel.buscar": "Search...",
    "painel.url_original": "Original URL",
    "painel.criado_em": "Created",
    "painel.link_curto": "Short link",
    "painel.acoes": "Actions",
    "painel.copiar": "Copy short link",
    "painel.ver_stats": "View statistics",
    "painel.ver_qr": "View QR Code",
    "painel.editar": "Edit link",
    "painel.excluir": "Delete link",
    "painel.vazio": "You haven't shortened any links yet.",

    "menu.principal": "Main menu",
    "menu.links": "Links",
    "menu.encurtar": "Shorten link",
    "menu.meus_links": "My links",
    "menu.meus_dominios": "My domains",
    "menu.conta": "Account",
    "menu.configuracoes": "Settings",
    "menu.chave_api": "API key",
    "menu.administracao": "Administration",
    "menu.todos_links": "All links",
    "menu.usuarios": "Users",
    "menu.dominios": "Domains",
    "menu.config_site": "Site settings",
    "menu.sair": "Sign out",

    "live.atualizado": "Updated just now",
    "live.ao_vivo": "Live",
  },
};

/** Traduz uma chave. Chave desconhecida volta como ela mesma, para ser vista. */
function t(chave, idioma) {
  const lang = IDIOMAS.includes(idioma) ? idioma : PADRAO;
  const texto = TEXTOS[lang][chave];
  if (texto !== undefined) return texto;

  // cai no português antes de desistir: um texto novo que ainda não foi
  // traduzido aparece no idioma original, que é melhor que a chave crua
  return TEXTOS[PADRAO][chave] !== undefined ? TEXTOS[PADRAO][chave] : chave;
}

/**
 * Descobre o idioma da requisição.
 *
 * O cookie vence o navegador: quem trocou no rodapé escolheu de propósito, e
 * essa escolha não deve ser desfeita pelo Accept-Language a cada visita.
 */
function idiomaDe(req) {
  const cookie = req.cookies && req.cookies.idioma;
  if (IDIOMAS.includes(cookie)) return cookie;

  const header = String((req.headers && req.headers["accept-language"]) || "");
  // "en-US,en;q=0.9,pt;q=0.8" -> procura o primeiro idioma que conhecemos
  for (const parte of header.split(",")) {
    const codigo = parte.trim().split(";")[0].slice(0, 2).toLowerCase();
    if (IDIOMAS.includes(codigo)) return codigo;
  }

  return PADRAO;
}

/** Código completo para o atributo lang do HTML. */
function tagHtml(idioma) {
  return idioma === "en" ? "en" : "pt-BR";
}

module.exports = { IDIOMAS, PADRAO, TEXTOS, t, idiomaDe, tagHtml };
