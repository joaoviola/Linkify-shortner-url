/**
 * Monta o app Express e o exporta, SEM escutar numa porta.
 *
 * A separação existe para o mesmo app servir os dois modos de execução:
 *   server/server.js  — processo de longa duração (VPS, cPanel). Chama listen().
 *   api/index.js      — função serverless (Vercel). Só exporta o app.
 *
 * Qualquer coisa específica de um dos modos (cron por setInterval, listen) fica
 * fora deste arquivo.
 */
const env = require("./env");

const cookieParser = require("cookie-parser");
const passport = require("passport");
const express = require("express");
const session = require("cookie-session");
const helmet = require("helmet");
const path = require("node:path");

const helpers = require("./handlers/helpers.handler");
const renders = require("./handlers/renders.handler");
const asyncHandler = require("./utils/asyncHandler");
const locals = require("./handlers/locals.handler");
const links = require("./handlers/links.handler");
const settings = require("./settings");
const routes = require("./routes");
const utils = require("./utils");

// intialize passport authentication library
require("./passport");

const app = express();

// this tells the express app that it's running behind a proxy server
// and thus it should get the IP address from the proxy server
if (env.TRUST_PROXY) {
  app.set("trust proxy", true);
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// use cookie sessions only when OIDC is enabled
// because only OIDC is using it
if (env.OIDC_ENABLED) {
  app.use(session({
    keys: [env.JWT_SECRET],
    maxAge: 1000 * 60 * 60 * 24 * 7, // expire after seven days
  }));
}

// Estáticos por caminho absoluto, não relativo ao diretório de trabalho.
// Em serverless o processo não é iniciado da raiz do projeto, e um caminho
// relativo faria o CSS e as imagens responderem 404.
const raiz = path.join(__dirname, "..");
app.use("/images", express.static(path.join(raiz, "custom/images")));
app.use("/css", express.static(path.join(raiz, "custom/css"), { extensions: ["css"] }));
app.use(express.static(path.join(raiz, "static")));

app.use(passport.initialize());
app.use(locals.isHTML);
app.use(asyncHandler(locals.config));

// template engine / serve html

app.set("view engine", "hbs");
app.set("views", [
  path.join(__dirname, "../custom/views"),
  path.join(__dirname, "views"),
]);
utils.registerHandlebarsHelpers();

// if is custom domain, redirect to the set homepage
app.use(asyncHandler(links.redirectCustomDomainHomepage));

// render html pages
app.use("/", routes.render);

// handle api requests
app.use("/api/v2", routes.api);
app.use("/api", routes.api);

// finally, redirect the short link to the target
app.get("/:id", asyncHandler(links.redirect));

// 404 pages that don't exist
app.get("*", renders.notFound);

// handle errors coming from above routes
app.use(helpers.error);

// Em serverless a primeira requisição de cada instância precisa das
// configurações carregadas. Dispara aqui, sem bloquear: o locals.config
// aguarda a mesma promessa antes de renderizar.
settings.load(true).catch(function () {
  // banco indisponível no boot não deve impedir o módulo de carregar;
  // o erro aparece na primeira requisição, com mensagem própria
});

module.exports = app;
