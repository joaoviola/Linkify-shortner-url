const { Router } = require("express");

const helpers = require("./../handlers/helpers.handler");
const locals = require("./../handlers/locals.handler");
const adNetworks = require("./ad_networks.routes");
const settings = require("./settings.routes");
const seo = require("./seo.routes");
const renders = require("./renders.routes");
const domains = require("./domain.routes");
const health = require("./health.routes");
const link = require("./link.routes");
const user = require("./user.routes");
const auth = require("./auth.routes");

const renderRouter = Router();
// antes das páginas: robots.txt, ads.txt e sitemap.xml precisam responder sem
// cair na rota de redirecionamento /:id
renderRouter.use(seo);
renderRouter.use(renders);

const apiRouter = Router();
apiRouter.use(locals.noLayout);
apiRouter.use("/admin/settings", settings);
apiRouter.use("/admin/anuncios", adNetworks);
apiRouter.use("/domains", domains);
apiRouter.use("/health", health);
apiRouter.use("/links", link);
apiRouter.use("/users", user);
apiRouter.use("/auth", auth);

module.exports = {
  api: apiRouter,
  render: renderRouter,
};
