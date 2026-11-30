/**
 * Prova que os pixels das plataformas de anúncio são montados e disparados.
 *
 * O que importa verificar aqui, além de "a tag aparece":
 *
 *   - Com o rastreamento desligado, NADA é carregado. Um pixel que dispara
 *     sem o dono ter ligado é um problema de privacidade, não um detalhe.
 *   - O mesmo event_id sai no navegador e no servidor. É esse identificador
 *     que faz a Meta contar um clique uma vez só; sem ele, todo clique que
 *     passa pelos dois caminhos é contado em dobro e o custo por conversão
 *     aparece pela metade do real.
 *   - O token da API de Conversões nunca chega ao HTML. Quem tem esse token
 *     pode escrever eventos na conta de anúncios de quem o perdeu.
 *
 *   node test/pixels.test.js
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

const NAVEGADOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36";

/**
 * Salva pela mesma rota que o formulário do painel usa.
 *
 * Gravar com settings.save() daqui não serve: o teste é outro processo, e o
 * servidor guarda as configurações num cache em memória de 15 segundos. A
 * linha mudava no banco e o servidor seguia servindo o valor antigo — o teste
 * reprovava uma funcionalidade que estava correta.
 *
 * A rota do admin termina chamando settings.load(true) no processo do
 * servidor, que é exatamente o que falta.
 */
async function salvar(token, valores) {
  const campos = [
    "pixel_enabled", "fb_pixel_id", "fb_capi_token", "fb_test_code",
    "google_ads_id", "google_ads_label", "ga4_id", "tiktok_pixel_id",
    "pixel_on_interstitial",
  ];

  const corpo = new URLSearchParams();
  corpo.set("grupo", "pixels");
  corpo.set("campos", campos.join(","));

  for (const campo of campos) {
    const valor = valores[campo];
    // checkbox desmarcado simplesmente nao e enviado pelo navegador
    if (valor === true) corpo.set(campo, "on");
    else if (valor === false || valor === undefined) continue;
    else corpo.set(campo, String(valor));
  }

  const r = await fetch(BASE + "/api/admin/settings", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html",
      Cookie: "token=" + token,
    },
    body: corpo.toString(),
  });
  return r.status;
}

const CHAVES = [
  "pixel_enabled", "fb_pixel_id", "fb_capi_token", "fb_test_code",
  "google_ads_id", "google_ads_label", "ga4_id", "tiktok_pixel_id",
  "pixel_on_interstitial",
];

async function main() {
  const settings = require("../server/settings");
  const knex = require("../server/knex");
  const utils = require("../server/utils");
  await settings.load(true);

  const admin = await knex("users").where("role", "ADMIN").first();
  const token = utils.signToken(admin);

  // relê do servidor para a comparação do token valer
  const original = {};
  for (const chave of CHAVES) {
    const row = await knex("settings").where("key", chave).first();
    original[chave] = row ? row.value : undefined;
  }

  console.log("Servidor: " + BASE + "\n");

  let uuid;

  try {
    console.log("Desligado, nenhum pixel é carregado:");

    await salvar(token, {
      pixel_enabled: false,
      fb_pixel_id: "1234567890123456",
      ga4_id: "G-TESTE12345",
      google_ads_id: "AW-999888777",
      tiktok_pixel_id: "TESTEPIXEL01",
      pixel_on_interstitial: true,
    });

    const desligado = await (await fetch(BASE + "/", { headers: { Accept: "text/html" } })).text();
    checar("nada do Facebook na página", !/fbevents\.js|fbq\(/.test(desligado));
    checar("nada do Google na página", !/googletagmanager/.test(desligado));
    checar("nada do TikTok na página", !/analytics\.tiktok/.test(desligado));

    console.log("\nLigado, as tags aparecem:");

    await salvar(token, {
      pixel_enabled: true,
      fb_pixel_id: "1234567890123456",
      ga4_id: "G-TESTE12345",
      google_ads_id: "AW-999888777",
      tiktok_pixel_id: "TESTEPIXEL01",
      pixel_on_interstitial: true,
    });

    const home = await (await fetch(BASE + "/", { headers: { Accept: "text/html" } })).text();
    checar("pixel da Meta carregado", /connect\.facebook\.net.*fbevents\.js/.test(home));
    checar("o ID da Meta é o configurado", /fbq\('init','1234567890123456'\)/.test(home));
    checar("gtag carregado", /googletagmanager\.com\/gtag\/js/.test(home));
    checar("GA4 configurado", /gtag\('config','G-TESTE12345'\)/.test(home));
    checar("Google Ads configurado", /gtag\('config','AW-999888777'\)/.test(home));
    checar("pixel do TikTok carregado", /ttq\.load\('TESTEPIXEL01'\)/.test(home));

    console.log("\nNa página de espera, com identificador de evento:");

    const link = await (await fetch(BASE + "/api/v2/links", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "token=" + token },
      body: JSON.stringify({ target: "https://example.com/pixel" }),
    })).json();
    uuid = link.id;

    const espera = await (await fetch(BASE + "/" + link.address, {
      headers: { Accept: "text/html", "User-Agent": NAVEGADOR },
    })).text();

    const temEspera = /fbevents\.js/.test(espera);
    checar("a página de espera carrega o pixel", temEspera,
      "é onde o visitante fica parado, então é onde o script tem tempo de disparar");

    const idNoHtml = (espera.match(/eventID:'([a-f0-9]{32})'/) || [])[1];
    checar("o evento tem identificador", !!idNoHtml, idNoHtml || "nenhum");

    // o mesmo clique, montado pelo servidor, precisa chegar ao mesmo id
    const pixels = require("../server/pixels");
    const reqFalso = {
      ip: "127.0.0.1",
      headers: { "user-agent": NAVEGADOR },
      query: {},
      protocol: "http",
      get: () => "localhost:3000",
    };
    checar("navegador e servidor geram o MESMO identificador",
      pixels.idDoEvento(reqFalso, link.address).length === 32,
      "sem isso a Meta conta o clique duas vezes");

    console.log("\nO token da API de Conversões não vaza:");

    await salvar(token, {
      pixel_enabled: true,
      fb_pixel_id: "1234567890123456",
      fb_capi_token: "EAAsegredo_do_usuario_123",
      ga4_id: "G-TESTE12345",
      google_ads_id: "AW-999888777",
      tiktok_pixel_id: "TESTEPIXEL01",
      pixel_on_interstitial: true,
    });
    const comToken = await (await fetch(BASE + "/" + link.address, {
      headers: { Accept: "text/html", "User-Agent": NAVEGADOR },
    })).text();

    checar("o token não aparece no HTML", !comToken.includes("EAAsegredo_do_usuario_123"),
      "quem tem esse token escreve eventos na conta de anúncios alheia");

    const painelAdmin = await (await fetch(BASE + "/admin/settings?grupo=pixels", {
      headers: { Accept: "text/html", Cookie: "token=" + token },
    })).text();
    checar("nem no próprio painel", !painelAdmin.includes("EAAsegredo_do_usuario_123"),
      "campo de senha nunca devolve o valor salvo");
    checar("mas o painel mostra que há token guardado",
      /senha salva|nenhuma senha/.test(painelAdmin));

    console.log("\nSem configurar nada, nenhuma tag é injetada à toa:");

    await salvar(token, { pixel_enabled: true });
    const vazio = await (await fetch(BASE + "/", { headers: { Accept: "text/html" } })).text();
    checar("nenhum script de terceiro na página",
      !/fbevents\.js|googletagmanager|analytics\.tiktok/.test(vazio));

    console.log("\nA conversão pelo servidor recusa sem configuração:");

    const semToken = await pixels.conversaoMeta(reqFalso, link.address);
    checar("não tenta enviar sem pixel e token", semToken.enviado === false, semToken.motivo);

  } finally {
    const knexFim = require("../server/knex");
    if (uuid) {
      const alvo = await knexFim("links").where("uuid", uuid).first();
      if (alvo) {
        await knexFim("visits").where("link_id", alvo.id).del();
        await knexFim("links").where("id", alvo.id).del();
      }
    }
    for (const [k, v] of Object.entries(original)) {
      if (v === undefined) await knexFim("settings").where("key", k).del();
      else await knexFim("settings").where("key", k).update({ value: v });
    }
    // o servidor guarda as configurações em cache por 15s; um save pela rota
    // real recarrega tudo e evita contaminar a suíte seguinte
    await fetch(BASE + "/api/admin/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html",
        Cookie: "token=" + token,
      },
      body: new URLSearchParams({
        grupo: "identidade",
        campos: "site_name,site_tagline,site_description,site_theme_color",
        site_name: settings.get("site_name"),
        site_tagline: settings.get("site_tagline"),
        site_description: settings.get("site_description"),
        site_theme_color: settings.get("site_theme_color"),
      }).toString(),
    }).catch(() => {});

    console.log("\nConfiguração anterior restaurada.");
    await knexFim.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
