const { Router } = require("express");

const ads = require("../handlers/ad_networks.handler");
const asyncHandler = require("../utils/asyncHandler");
const auth = require("../handlers/auth.handler");

const router = Router();

// toda a gestão de redes de anúncio é exclusiva do administrador
router.use(
  asyncHandler(auth.apikey),
  asyncHandler(auth.jwt),
  asyncHandler(auth.admin)
);

router.get("/", asyncHandler(ads.list));
router.get("/nova", asyncHandler(ads.newForm));
router.get("/:id/editar", asyncHandler(ads.editForm));
router.get("/:id/confirmar-exclusao", asyncHandler(ads.confirmRemove));

router.post("/", asyncHandler(ads.create));
router.post("/:id", asyncHandler(ads.edit));
router.post("/:id/alternar", asyncHandler(ads.toggle));
router.delete("/:id", asyncHandler(ads.remove));

module.exports = router;
