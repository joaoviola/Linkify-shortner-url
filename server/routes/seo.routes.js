const { Router } = require("express");

const settings = require("../settings");

const router = Router();

/**
 * robots.txt gerado na hora.
 *
 * O arquivo estático que vinha no projeto tinha "Disallow: /", ou seja,
 * bloqueava o site inteiro nos buscadores. Num SaaS que vive de tráfego isso é
 * o oposto do desejado, então agora quem decide é a configuração do painel.
 *
 * Em qualquer caso as páginas de redirecionamento, o painel e as telas de conta
 * ficam fora do índice: elas não têm conteúdo para ranquear e só gastariam
 * orçamento de rastreamento.
 */
router.get("/robots.txt", async function (req, res) {
  await settings.load();

  const custom = settings.get("robots_txt");
  res.type("text/plain");

  if (custom && String(custom).trim()) {
    res.send(String(custom).trim() + "\n");
    return;
  }

  if (!settings.get("allow_indexing")) {
    res.send("User-agent: *\nDisallow: /\n");
    return;
  }

  const domain = settings.get("main_domain");
  const lines = [
    "User-agent: *",
    "Allow: /$",
    "Disallow: /admin",
    "Disallow: /settings",
    "Disallow: /stats",
    "Disallow: /login",
    "Disallow: /logout",
    "Disallow: /reset-password",
    "Disallow: /verify",
    "Disallow: /verify-email",
    "Disallow: /create-admin",
    "Disallow: /api/",
  ];
  if (domain) lines.push("", "Sitemap: https://" + domain + "/sitemap.xml");

  res.send(lines.join("\n") + "\n");
});

/**
 * ads.txt — várias redes de anúncio só liberam a monetização depois de
 * encontrar este arquivo com o conteúdo que elas fornecem.
 * Sem nada configurado, responde 404 em vez de um arquivo vazio, que algumas
 * redes interpretam como configuração inválida.
 */
router.get("/ads.txt", async function (req, res) {
  await settings.load();

  const content = settings.get("ads_txt");
  if (!content || !String(content).trim()) {
    res.status(404).type("text/plain").send("Not found\n");
    return;
  }

  res.type("text/plain").send(String(content).trim() + "\n");
});

/**
 * Sitemap mínimo, com as páginas públicas. Os links encurtados ficam de fora de
 * propósito: são redirecionamentos, não conteúdo indexável.
 */
router.get("/sitemap.xml", async function (req, res) {
  await settings.load();

  if (!settings.get("allow_indexing")) {
    res.status(404).type("text/plain").send("Not found\n");
    return;
  }

  const domain = settings.get("main_domain");
  const base = "https://" + domain;
  const paths = ["/", "/terms"];
  const today = new Date().toISOString().slice(0, 10);

  const urls = paths
    .map(p => `  <url>\n    <loc>${base}${p}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`)
    .join("\n");

  res.type("application/xml").send(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls +
    "\n</urlset>\n"
  );
});

module.exports = router;
