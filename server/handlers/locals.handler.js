const settings = require("../settings");
const query = require("../queries");
const utils = require("../utils");
const env = require("../env");

function isHTML(req, res, next) {
  const accepts = req.accepts(["json", "html"]);
  req.isHTML = accepts === "html";
  next();
}

function noLayout(req, res, next) {
  res.locals.layout = null;
  next();
}

/**
 * Marca a requisição como "área da conta".
 *
 * Só aqui o menu lateral existe. Nas páginas públicas — apresentação, login,
 * termos, denúncia, 404, link protegido — o site usa um cabeçalho simples, como
 * fazem os encurtadores comerciais: a navegação da conta não tem o que fazer na
 * frente de quem ainda não entrou.
 */
function appShell(req, res, next) {
  res.locals.app_shell = true;
  next();
}

function viewTemplate(template) {
  return function (req, res, next) {
    req.viewTemplate = template;
    next();
  }
}

async function config(req, res, next) {
  // recarrega do banco respeitando o TTL, para que uma alteração no painel do
  // admin apareça no site sem reiniciar o app
  await settings.load();

  // tudo que é editável no painel entra como local de uma vez
  Object.assign(res.locals, settings.all());

  // o que continua vindo só do ambiente
  res.locals.server_ip_address = env.SERVER_IP_ADDRESS;
  res.locals.server_cname_address = env.SERVER_CNAME_ADDRESS;
  res.locals.disallow_login_form = env.DISALLOW_LOGIN_FORM;
  res.locals.login_disabled = env.DISALLOW_LOGIN_FORM && !env.OIDC_ENABLED;
  res.locals.oidc_enabled = env.OIDC_ENABLED;
  res.locals.oidc_button_text = env.OIDC_BUTTON_TEXT;
  res.locals.custom_styles = utils.getCustomCSSFileNames();

  // mail_enabled, report_email e contact_email já vêm do Object.assign acima,
  // porque agora são configurações do painel — não sobrescrever com o ambiente.

  // nomes que as views já usavam, agora alimentados pelas configurações
  res.locals.default_domain = settings.get("main_domain") || env.DEFAULT_DOMAIN;
  res.locals.disallow_registration = !settings.get("allow_registration");

  // os anúncios só saem se a chave geral estiver ligada
  res.locals.show_ads = !!settings.get("ads_enabled");

  // Códigos das redes cadastradas, agrupados por posição.
  // Só consulta o banco quando os anúncios estão ligados e a resposta é HTML —
  // não faz sentido pagar essa consulta numa chamada de API ou com anúncio
  // desligado.
  if (res.locals.show_ads && req.isHTML) {
    try {
      const { head, porPosicao } = await query.adNetwork.getActiveByPosition();
      res.locals.ads_head_scripts = head;
      res.locals.ads = porPosicao;
    } catch (error) {
      // tabela ainda não migrada não deve derrubar a página
      res.locals.ads = {};
    }
  } else {
    res.locals.ads = {};
  }

  // caminho atual: destaca o item ativo no menu lateral e monta o canonical
  // Tags das plataformas de anúncio nas páginas do site. A página de espera
  // monta as suas no próprio handler, porque lá o identificador do clique
  // precisa casar com o evento enviado pelo servidor.
  if (req.isHTML) {
    try {
      res.locals.pixel_tags = require("../pixels").tags(req, null);
    } catch {
      // um erro ao montar tag de terceiro não pode derrubar a página
      res.locals.pixel_tags = "";
    }
  }

  res.locals.current_path = req.path;

  // Idioma da requisição (cookie > navegador > português). Fica em locals para
  // o helper {{t}} traduzir sem precisar receber o idioma em cada chamada, e
  // para o <html lang> sair correto.
  const i18n = require("../i18n");
  res.locals.idioma = i18n.idiomaDe(req);
  res.locals.html_lang = i18n.tagHtml(res.locals.idioma);
  res.locals.idioma_alternativo = res.locals.idioma === "pt" ? "en" : "pt";

  // Somente as páginas públicas podem ir para o índice. Painel, conta e
  // estatísticas não têm conteúdo para ranquear e, indexados, expõem a
  // estrutura interna do site — então ganham noindex mesmo com a indexação
  // ligada. A configuração do admin decide apenas o resto.
  const PUBLIC_PATHS = ["/", "/terms", "/report"];
  res.locals.allow_indexing =
    !!settings.get("allow_indexing") && PUBLIC_PATHS.includes(req.path);

  // o rodapé só é renderizado se tiver alguma coisa dentro
  res.locals.has_footer = !!(
    settings.get("footer_text") ||
    settings.get("footer_show_terms") ||
    settings.get("report_email") ||
    settings.get("contact_email")
  );

  // a cor de destaque é injetada num bloco <style>. O campo é editável só pelo
  // admin, mas validar o formato evita que um valor digitado errado escape do
  // bloco e quebre a página.
  const theme = String(settings.get("site_theme_color") || "");
  res.locals.theme_color = /^#[0-9a-fA-F]{3,8}$/.test(theme) ? theme : "#2563eb";

  next();
}

async function user(req, res, next) {
  const user = req.user;
  res.locals.user = user;
  res.locals.domains = user && (await query.domain.get({ user_id: user.id })).map(utils.sanitize.domain);
  next();
}

function newPassword(req, res, next) {
  res.locals.reset_password_token = req.body.reset_password_token;
  next();
}

function createLink(req, res, next) {
  res.locals.show_advanced = !!req.body.show_advanced;
  next();
}

function editLink(req, res, next) {
  res.locals.id = req.params.id;
  res.locals.class = "no-animation";
  next();
}

function protected(req, res, next) {
  res.locals.id = req.params.id;
  next();
}

function adminTable(req, res, next) {
  res.locals.query = {
    anonymous: req.query.anonymous,
    domain: req.query.domain,
    domains: req.query.domains,
    links: req.query.links,
    role: req.query.role,
    search: req.query.search,
    user: req.query.user,
    verified: req.query.verified,
  };
  next();
}

module.exports = {
  adminTable,
  appShell,
  config,
  createLink,
  editLink,
  isHTML,
  newPassword,
  noLayout,
  protected,
  user,
  viewTemplate,
}