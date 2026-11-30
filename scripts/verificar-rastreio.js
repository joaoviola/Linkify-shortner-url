/**
 * Verifica se a localização do clique funciona, ANTES de publicar.
 *
 *   npm run verificar:rastreio
 *
 * Por que isto existe: em localhost nenhum clique tem país. O endereço de
 * quem acessa a própria máquina é 127.0.0.1, que não pertence a país nenhum —
 * não há o que consultar. Testando assim o relatório mostra só "Não
 * identificado", e é impossível saber se o rastreamento está funcionando ou
 * quebrado.
 *
 * Este script resolve isso pelo caminho real: injeta IPs públicos de verdade
 * em X-Forwarded-For, que é exatamente o cabeçalho que nginx, Apache e
 * Cloudflare preenchem em produção. Se os países saírem certos aqui, saem
 * certos no servidor.
 *
 * O servidor precisa estar rodando e TRUST_PROXY ligado.
 */
const BASE = "http://localhost:3000";
const path = require("node:path");
const RAIZ = path.join(__dirname, "..");

const VISITANTES = [
  { ip: "105.168.1.1", esperado: "Angola" },
  { ip: "105.168.1.2", esperado: "Angola" },
  { ip: "105.168.1.3", esperado: "Angola" },
  { ip: "187.1.1.1", esperado: "Brasil" },
  { ip: "193.136.1.1", esperado: "Portugal" },
  { ip: "197.218.1.1", esperado: "Moçambique" },
];

(async () => {
  const knex = require(RAIZ + "/server/knex");
  const utils = require(RAIZ + "/server/utils");
  const paises = require(RAIZ + "/server/utils/paises");

  const admin = await knex("users").where("role", "ADMIN").first();
  const token = utils.signToken(admin);

  const link = await (await fetch(BASE + "/api/v2/links", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: "token=" + token },
    body: JSON.stringify({ target: "https://example.com/prova-de-localizacao" }),
  })).json();

  console.log("link de teste:", link.link);
  console.log("");
  console.log("Cliques simulados (só IP, SEM cabeçalho de país):");

  for (const v of VISITANTES) {
    const r = await fetch(BASE + "/" + link.address, {
      headers: {
        Accept: "text/html",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        "X-Forwarded-For": v.ip,
      },
    });
    console.log("  " + v.ip.padEnd(16) + " HTTP " + r.status + "   (esperado: " + v.esperado + ")");
  }

  await new Promise(x => setTimeout(x, 2500));

  const alvo = await knex("links").where("uuid", link.id).first();
  const linhas = await knex("visits").where("link_id", alvo.id).select("countries");

  const soma = {};
  for (const l of linhas) {
    const c = typeof l.countries === "string" ? JSON.parse(l.countries) : l.countries;
    for (const [k, n] of Object.entries(c || {})) soma[k] = (soma[k] || 0) + n;
  }

  console.log("");
  console.log("O que o banco gravou:", JSON.stringify(soma));
  console.log("");
  console.log("Como aparece no relatório:");
  for (const p of paises.listar(soma)) {
    console.log("  " + p.bandeira + "  " + p.nome.padEnd(14) + p.cliques + " clique(s)   " + p.porcentagem + "%");
  }

  const bloco = await (await fetch(BASE + "/api/links/origem", {
    headers: { Accept: "text/html", Cookie: "token=" + token },
  })).text();

  console.log("");
  console.log("Angola aparece na visão geral:", /Angola/.test(bloco) ? "SIM" : "NÃO");

  await knex("visits").where("link_id", alvo.id).del();
  await knex("links").where("id", alvo.id).del();
  await knex.destroy();
})();
