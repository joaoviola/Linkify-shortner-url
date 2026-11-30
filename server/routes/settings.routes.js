const { Router } = require("express");

const settings = require("../handlers/settings.handler");
const asyncHandler = require("../utils/asyncHandler");
const auth = require("../handlers/auth.handler");

const router = Router();

// só administrador altera a configuração do site
router.post(
  "/testar-email",
  asyncHandler(auth.apikey),
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin),
  asyncHandler(settings.testEmail)
);

// prévia do modelo de e-mail, aberta numa aba nova a partir do painel
router.get(
  "/previa-email/:nome",
  asyncHandler(auth.apikey),
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin),
  asyncHandler(settings.previewEmail)
);

router.post(
  "/",
  asyncHandler(auth.apikey),
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin),
  asyncHandler(settings.save)
);

module.exports = router;
