const { Router } = require("express");

const helpers = require("../handlers/helpers.handler");
const renders = require("../handlers/renders.handler");
const asyncHandler = require("../utils/asyncHandler");
const locals = require("../handlers/locals.handler");
const auth = require("../handlers/auth.handler");
const settings = require("../settings");
const env = require("../env");

const router = Router();

/**
 * Troca o idioma e volta para a página de onde veio.
 *
 * Grava num cookie em vez de prefixar a URL (/pt/, /en/): o endereço curto é
 * o produto aqui, e duplicar cada rota em dois idiomas dobraria o conteúdo
 * indexável sem nada a ganhar. O cookie não é httpOnly porque não é segredo,
 * e dura um ano para a escolha não se perder.
 */
router.get("/idioma/:codigo", function (req, res) {
  const i18n = require("../i18n");
  const codigo = i18n.IDIOMAS.includes(req.params.codigo) ? req.params.codigo : i18n.PADRAO;

  res.cookie("idioma", codigo, {
    maxAge: 1000 * 60 * 60 * 24 * 365,
    httpOnly: false,
    sameSite: "Lax",
  });

  // só aceita destino interno: um "voltar" vindo da query é entrada do
  // usuário e, sem filtro, viraria redirecionamento aberto para fora do site
  const voltar = String(req.query.voltar || "/");
  res.redirect(voltar.startsWith("/") && !voltar.startsWith("//") ? voltar : "/");
});

// pages
router.get(
  "/",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(helpers.adminSetup),
  asyncHandler(locals.user), 
  asyncHandler(renders.homepage)
);

router.get(
  "/login", 
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(helpers.adminSetup),
  asyncHandler(renders.login)
);

router.get(
  "/login/oidc", 
  locals.viewTemplate("login"),
  auth.featureAccess([env.OIDC_ENABLED]),
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(auth.oidc),
  asyncHandler(auth.login)
);

router.get(
  "/logout", 
  asyncHandler(renders.logout)
);

router.get(
  "/create-admin", 
  asyncHandler(renders.createAdmin)
);

router.get(
  "/404", 
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.notFound)
);

router.get(
  "/settings",
  asyncHandler(auth.jwtPage),
  locals.appShell,
  asyncHandler(locals.user),
  asyncHandler(renders.settings)
);

router.get(
  "/links",
  asyncHandler(auth.jwtPage),
  locals.appShell,
  asyncHandler(locals.user),
  asyncHandler(renders.links)
);

router.get(
  "/admin",
  asyncHandler(auth.jwtPage),
  asyncHandler(auth.admin),
  locals.appShell,
  asyncHandler(locals.user),
  asyncHandler(renders.admin)
);

router.get(
  "/admin/settings",
  asyncHandler(auth.jwtPage),
  asyncHandler(auth.admin),
  locals.appShell,
  asyncHandler(locals.user),
  asyncHandler(renders.adminSettings)
);

router.get(
  "/stats",
  asyncHandler(auth.jwtPage),
  locals.appShell,
  asyncHandler(locals.user),
  asyncHandler(renders.stats)
);

router.get(
  "/banned",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.banned)
);

router.get(
  "/report",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.report)
);

router.get(
  "/reset-password",
  auth.featureAccessPage([() => settings.get("mail_enabled")]),
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.resetPassword)
);

router.get(
  "/reset-password/:resetPasswordToken",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.resetPasswordSetNewPassword)
);

router.get(
  "/verify-email/:changeEmailToken",
  asyncHandler(auth.changeEmail),
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.verifyChangeEmail)
);

router.get(
  "/verify/:verificationToken",
  asyncHandler(auth.verify),
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.verify)
);

router.get(
  "/terms",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.terms)
);

router.get(
  "/privacy",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.privacy)
);

router.get(
  "/cookies",
  asyncHandler(auth.jwtLoosePage),
  asyncHandler(locals.user),
  asyncHandler(renders.cookies)
);

// partial renders
router.get(
  "/confirm-link-delete", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(renders.confirmLinkDelete)
);

router.get(
  "/confirm-link-ban", 
  locals.noLayout,
  locals.viewTemplate("partials/links/dialog/message"),
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.confirmLinkBan)
);

router.get(
  "/confirm-user-delete", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.confirmUserDelete)
);

router.get(
  "/confirm-user-ban", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.confirmUserBan)
);

router.get(
  "/create-user", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.createUser)
);

router.get(
  "/add-domain", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.addDomainAdmin)
);


router.get(
  "/confirm-domain-ban", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.confirmDomainBan)
);


router.get(
  "/confirm-domain-delete-admin", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.confirmDomainDeleteAdmin)
);

router.get(
  "/link/edit/:id",
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(renders.linkEdit)
);

router.get(
  "/admin/link/edit/:id",
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin), 
  asyncHandler(renders.linkEditAdmin)
);

router.get(
  "/add-domain-form", 
  locals.noLayout,
  asyncHandler(auth.jwt),
  asyncHandler(renders.addDomainForm)
);

router.get(
  "/confirm-domain-delete", 
  locals.noLayout,
  locals.viewTemplate("partials/settings/domain/delete"),
  asyncHandler(auth.jwt),
  asyncHandler(renders.confirmDomainDelete)
);

router.get(
  "/get-report-email", 
  locals.noLayout,
  locals.viewTemplate("partials/report/email"),
  asyncHandler(renders.getReportEmail)
);

router.get(
  "/get-support-email", 
  locals.noLayout,
  locals.viewTemplate("partials/support_email"),
  asyncHandler(renders.getSupportEmail)
);

module.exports = router;
