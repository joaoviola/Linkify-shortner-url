/**
 * Prova que um domínio mal configurado não derruba os links.
 *
 * O defeito relatado: o campo "domínio padrão dos links" aceitou um domínio
 * que não aponta para o servidor, e a partir daí todo link passou a ser
 * exibido com aquele endereço — exibido, mas sem abrir para ninguém. O sintoma
 * ("meu link dá not found") não tem relação visível com a causa.
 *
 * A proteção é a verificação de rede em server/dominio.js: o domínio só é
 * usado depois de responder confirmando que é esta instalação. Enquanto isso
 * não acontece, os links saem pelo domínio da plataforma, que sempre funciona.
 *
 *   node test/dominio.test.js
 */
const BASE = process.env.BASE || "http://localhost:3000";

let passou = 0;
let falhou = 0;

function checar(desc, cond, detalhe) {
  if (cond) {
    passou++;
    console.log("  OK    " + desc);
  } else {
    falhou++;
    console.log(" FALHA  " + desc + (detalhe ? "  -> " + detalhe : ""));
  }
}

async function main() {
  const settings = require("../server/settings");
  const knex = require("../server/knex");
  await settings.load(true);

  const dominio = require("../server/dominio");
  const utils = require("../server/utils");

  const original = await knex("settings").where("key", "link_domain").first();
  const plataforma = settings.get("main_domain");

  console.log("Servidor: " + BASE);
  console.log("Domínio da plataforma: " + plataforma + "\n");

  try {
    console.log("A identidade da instalação é publicada no health check:");

    const res = await fetch(BASE + "/api/v2/health");
    const identidade = res.headers.get("x-linkify-install");
    checar("o health check responde", res.status === 200);
    checar("devolve o cabeçalho de identidade", !!identidade, String(identidade));
    checar(
      "a identidade confere com a deste processo",
      identidade === dominio.IDENTIDADE,
      identidade + " vs " + dominio.IDENTIDADE
    );

    console.log("\nDomínio que não aponta para cá é ignorado:");

    await knex("settings")
      .where("key", "link_domain")
      .update({ value: "dominio-que-nao-existe-" + Date.now() + ".invalid" });
    await settings.load(true);

    const situacao = await dominio.verificar();
    checar(
      "a verificação não aprova o domínio",
      situacao.veredito !== "ok",
      String(situacao.veredito)
    );

    const url = utils.getShortURL("exemplo", null);
    checar(
      "o link gerado usa o domínio da plataforma",
      url.link.startsWith(plataforma + "/"),
      url.url
    );
    checar(
      "o domínio inválido não aparece no link",
      !url.url.includes(".invalid"),
      url.url
    );

    console.log("\nDomínio em branco cai no domínio principal:");

    await knex("settings").where("key", "link_domain").update({ value: "" });
    await settings.load(true);
    await dominio.verificar();

    const url2 = utils.getShortURL("exemplo", null);
    checar(
      "o link usa o domínio principal",
      url2.link.startsWith(plataforma + "/"),
      url2.url
    );

    console.log("\nO protocolo não inventa HTTPS onde não há certificado:");

    checar(
      "endereço local sai como http",
      !utils.semTLS(plataforma) || url2.url.startsWith("http://"),
      url2.url
    );

    console.log("\nO painel recusa um domínio de terceiros:");

    const utilsAuth = require("../server/utils");
    const admin = await knex("users").where("role", "ADMIN").first();
    const token = utilsAuth.signToken(admin);

    const body = new URLSearchParams({
      grupo: "dominios",
      campos: "main_domain,link_domain,force_https",
      main_domain: plataforma,
      link_domain: "goo.gl",
    });

    const resp = await fetch(BASE + "/api/admin/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html",
        Cookie: "token=" + token,
      },
      body: body.toString(),
    });
    const html = await resp.text();

    checar(
      "a resposta volta em 200 (htmx não troca conteúdo em 4xx)",
      resp.status === 200,
      "status " + resp.status
    );
    checar(
      "a recusa é explicada na tela",
      /não é um domínio deste servidor/.test(html),
      "mensagem não encontrada"
    );

    const depois = await knex("settings").where("key", "link_domain").first();
    checar(
      "o domínio recusado não foi gravado",
      !depois || depois.value !== "goo.gl",
      depois && depois.value
    );

  } finally {
    if (original) {
      await knex("settings").where("key", "link_domain").update({ value: original.value });
    } else {
      await knex("settings").where("key", "link_domain").del();
    }
    await settings.load(true);
    console.log("\nEstado anterior restaurado.");
    await knex.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
