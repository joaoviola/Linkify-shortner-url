const siteSettings = require("../settings");
const query = require("../queries");
const utils = require("../utils");
const env = require("../env");

/** 
*
* PAGES
*
**/

/**
 * A raiz do site atende dois públicos diferentes:
 *
 * - logado:    painel da conta, com os números no topo e a lista de links.
 *              Ganha o menu lateral.
 * - deslogado: página de apresentação do serviço, com cabeçalho público.
 *              Sem menu lateral — a navegação da conta não serve para quem
 *              ainda não entrou.
 */
async function homepage(req, res) {
  if (req.user) {
    res.locals.app_shell = true;

    const summary = await query.link.summary(req.user.id);

    res.render("dashboard", {
      title: "Meu painel",
      summary,
      // só mostra os cartões depois do primeiro link: numa conta nova quatro
      // zeros não informam nada e só empurram o campo de encurtar para baixo
      show_summary: summary.total_links > 0,
    });
    return;
  }

  const site_name = siteSettings.get("site_name");
  const dominio = siteSettings.get("main_domain") || env.DEFAULT_DOMAIN;
  const base = "https://" + dominio;
  const faq = perguntasFrequentes(res.locals.idioma);

  res.render("homepage", {
    title: siteSettings.get("site_tagline") || "Encurtador de links gratuito",
    faq,
    structured_data: utils.structuredData({ site_name, base, faq }),
  });
}

/**
 * Perguntas frequentes da página inicial.
 *
 * Servem a dois propósitos ao mesmo tempo: respondem o visitante e alimentam o
 * bloco de FAQ do Google (schema FAQPage). É o conteúdo que faz um encurtador
 * aparecer em busca orgânica — sem texto na página, não há o que ranquear.
 *
 * Montadas a partir do arquivo de idiomas, e não de uma lista fixa aqui: a
 * página e os dados estruturados precisam dizer exatamente a mesma coisa, e
 * manter duas listas à mão garantiria que uma hora elas divergiriam.
 */
function perguntasFrequentes(idioma) {
  const { t } = require("../i18n");
  const perguntas = [];

  for (let n = 1; n <= 7; n++) {
    perguntas.push({
      q: t("home.faq.p" + n, idioma),
      a: t("home.faq.r" + n, idioma),
    });
  }

  return perguntas;
}

/**
 * Os quatro cartões de recurso da página inicial.
 *
 * O ícone é o nome do símbolo do Material, como na interface entregue.
 */
function recursosDaHome(idioma) {
  const { t } = require("../i18n");

  return [
    { icone: "pie_chart", titulo: t("home.f1.titulo", idioma), texto: t("home.f1.texto", idioma) },
    { icone: "edit", titulo: t("home.f2.titulo", idioma), texto: t("home.f2.texto", idioma) },
    { icone: "qr_code_2", titulo: t("home.f3.titulo", idioma), texto: t("home.f3.texto", idioma) },
    { icone: "shield", titulo: t("home.f4.titulo", idioma), texto: t("home.f4.texto", idioma) },
  ];
}

async function login(req, res) {
  if (req.user) {
    res.redirect("/");
    return;
  }
  
  res.render("login", {
    title: "Entrar ou criar conta"
  });
}

function logout(req, res) {
  utils.deleteCurrentToken(res);
  res.render("logout", {
    title: "Encerrando a sessão.."
  });
}

async function createAdmin(req, res) {
  const isThereAUser = await query.user.findAny();
  if (isThereAUser) {
    res.redirect("/login");
    return;
  }
  res.render("create_admin", {
    title: "Criar conta de administrador"
  });
}

function notFound(req, res) {
  res.status(404).render("404", {
    title: "404 - Página não encontrada"
  });
}

// Página dedicada à lista de links.
// Antes o menu apontava para "/#links", uma âncora que não existia em nenhuma
// view — clicar em "Meus links" não levava a lugar nenhum.
function links(req, res) {
  res.render("links", {
    title: "Meus links"
  });
}

function settings(req, res) {
  res.render("settings", {
    title: "Configurações"
  });
}

/**
 * Painel de administração.
 *
 * As três listas (links, usuários, domínios) são abas carregadas por htmx
 * dentro da mesma tabela. Antes só dava para alcançá-las clicando na aba, o que
 * escondia a lista de usuários de quem não sabia que ela existia. Agora a aba
 * inicial vem da URL, então o menu lateral consegue apontar direto para cada
 * uma.
 */
function admin(req, res) {
  const ABAS = ["links", "usuarios", "dominios"];
  const aba = ABAS.includes(req.query.aba) ? req.query.aba : "links";

  res.render("admin", {
    title: "Administração",
    // o título da tabela é definido pelo próprio partial dela, por hx-swap-oob;
    // aqui só escolhemos qual tabela renderizar
    tab_links: aba === "links",
    tab_usuarios: aba === "usuarios",
    tab_dominios: aba === "dominios",
  });
}

// monta o painel /admin/settings a partir do catálogo em server/settings.js,
// então adicionar uma configuração nova não exige mexer nesta view
function adminSettings(req, res) {
  const active = siteSettings.GROUPS.some(group => group.id === req.query.grupo)
    ? req.query.grupo
    : siteSettings.GROUPS[0].id;

  res.render("admin_settings", {
    title: "Configurações do site",
    groups: siteSettings.GROUPS.map(group => ({
      ...group,
      is_active: group.id === active,
    })),
    // precisa chamar "group": é o nome que o partial usa no campo oculto que
    // diz ao servidor qual grupo está sendo salvo
    group: active,
    fields: siteSettings.fieldsOf(active),
    saved: req.query.salvo === "1",
  });
}

function stats(req, res) {
  res.render("stats", {
    title: "Estatísticas"
  });
}

async function banned(req, res) {
  res.render("banned", {
    title: "Link bloqueado",
  });
}

async function report(req, res) {
  if (!siteSettings.get("report_email")) {
    res.redirect("/");
    return;
  }
  res.render("report", {
    title: "Denunciar abuso",
  });
}

async function resetPassword(req, res) {
  res.render("reset_password", {
    title: "Redefinir senha",
  });
}

async function resetPasswordSetNewPassword(req, res) {
  const reset_password_token = req.params.resetPasswordToken;
  
  if (reset_password_token) {
    const user = await query.user.find(
      {
        reset_password_token,
        reset_password_expires: [">", utils.dateToUTC(new Date())]
      }
    );
    if (user) {
      res.locals.token_verified = true;
    }
  }

  
  res.render("reset_password_set_new_password", {
    title: "Redefinir senha",
    ...(res.locals.token_verified && { reset_password_token }),
  });
}

async function verifyChangeEmail(req, res) {
  res.render("verify_change_email", {
    title: "Confirmando e-mail",
  });
}

async function verify(req, res) {
  res.render("verify", {
    title: "Confirmando conta",
  });
}

async function terms(req, res) {
  res.render("terms", {
    title: "Termos de uso",
  });
}

async function privacy(req, res) {
  res.render("privacy", {
    title: "Política de privacidade",
  });
}

async function cookies(req, res) {
  res.render("cookies", {
    title: "Política de cookies",
  });
}

/**
*
* PARTIALS
*
**/

async function confirmLinkDelete(req, res) {
  const link = await query.link.find({
    uuid: req.query.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });
  if (!link) {
    return res.render("partials/links/dialog/message", {
      layout: false,
      message: "Link não encontrado."
    });
  }
  res.render("partials/links/dialog/delete", {
    layout: false,
    link: utils.getShortURL(link.address, link.domain).link,
    id: link.uuid
  });
}

async function confirmLinkBan(req, res) {
  const link = await query.link.find({
    uuid: req.query.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });
  if (!link) {
    return res.render("partials/links/dialog/message", {
      message: "Link não encontrado."
    });
  }
  res.render("partials/links/dialog/ban", {
    link: utils.getShortURL(link.address, link.domain).link,
    id: link.uuid
  });
}

async function confirmUserDelete(req, res) {
  const user = await query.user.find({ id: req.query.id });
  if (!user) {
    return res.render("partials/admin/dialog/message", {
      layout: false,
      message: "Usuário não encontrado."
    });
  }
  res.render("partials/admin/dialog/delete_user", {
    layout: false,
    email: user.email,
    id: user.id
  });
}

async function confirmUserBan(req, res) {
  const user = await query.user.find({ id: req.query.id });
  if (!user) {
    return res.render("partials/admin/dialog/message", {
      layout: false,
      message: "Usuário não encontrado."
    });
  }
  res.render("partials/admin/dialog/ban_user", {
    layout: false,
    email: user.email,
    id: user.id
  });
}

async function createUser(req, res) {
  res.render("partials/admin/dialog/create_user", {
    layout: false,
  });
}

async function addDomainAdmin(req, res) {
  res.render("partials/admin/dialog/add_domain", {
    layout: false,
  });
}

async function addDomainForm(req, res) {
  res.render("partials/settings/domain/add_form");
}

async function confirmDomainDelete(req, res) {
  const domain = await query.domain.find({
    uuid: req.query.id,
    user_id: req.user.id
  });
  if (!domain) {
    throw new utils.CustomError("Domínio não encontrado.", 400);
  }
  res.render("partials/settings/domain/delete", {
    ...utils.sanitize.domain(domain)
  });
}

async function confirmDomainBan(req, res) {
  const domain = await query.domain.find({
    id: req.query.id
  });
  if (!domain) {
    throw new utils.CustomError("Domínio não encontrado.", 400);
  }
  const hasUser = !!domain.user_id;
  const hasLink = await query.link.find({ domain_id: domain.id });
  res.render("partials/admin/dialog/ban_domain", {
    id: domain.id,
    address: domain.address,
    hasUser,
    hasLink,
  });
}

async function confirmDomainDeleteAdmin(req, res) {
  const domain = await query.domain.find({
    id: req.query.id
  });
  if (!domain) {
    throw new utils.CustomError("Domínio não encontrado.", 400);
  }
  const hasLink = await query.link.find({ domain_id: domain.id });
  res.render("partials/admin/dialog/delete_domain", {
    id: domain.id,
    address: domain.address,
    hasLink,
  });
}

async function getReportEmail(req, res) {
  if (!siteSettings.get("report_email")) {
    throw new utils.CustomError("Nenhum e-mail de denúncias está configurado.", 400);
  }
  res.render("partials/report/email", {
    report_email_address: String(siteSettings.get("report_email")).replace("@", "[at]")
  });
}

async function getSupportEmail(req, res) {
  if (!siteSettings.get("contact_email")) {
    throw new utils.CustomError("Nenhum e-mail de suporte está configurado.", 400);
  }
  await utils.sleep(500);
  res.render("partials/support_email", {
    email: siteSettings.get("contact_email"),
  });
}

async function linkEdit(req, res) {
  const link = await query.link.find({
    uuid: req.params.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });
  res.render("partials/links/edit", {
    ...(link && utils.sanitize.link_html(link)),
    domain: link.domain || env.DEFAULT_DOMAIN,
  });
}

async function linkEditAdmin(req, res) {
  const link = await query.link.find({
    uuid: req.params.id,
  });
  res.render("partials/admin/links/edit", {
    ...(link && utils.sanitize.link_html(link)),
    domain: link.domain || env.DEFAULT_DOMAIN,
  });
}

module.exports = {
  addDomainAdmin,
  addDomainForm,
  admin,
  adminSettings,
  banned,
  confirmDomainBan,
  confirmDomainDelete,
  confirmDomainDeleteAdmin,
  confirmLinkBan,
  confirmLinkDelete,
  confirmUserBan,
  confirmUserDelete,
  cookies,
  createAdmin,
  createUser,
  getReportEmail,
  getSupportEmail,
  homepage,
  linkEdit,
  linkEditAdmin,
  login,
  logout,
  links,
  notFound,
  privacy,
  report,
  resetPassword,
  resetPasswordSetNewPassword,
  settings,
  stats,
  terms,
  verifyChangeEmail,
  verify,
}
