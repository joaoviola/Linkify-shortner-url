/**
 * Prova que o caminho principal do produto funciona de ponta a ponta:
 *
 *   criar link -> a URL exibida é abrível -> ela abre a página de espera ->
 *   a página tem contagem, botão e os anúncios -> o botão leva ao destino
 *
 * Este é o teste que faltava. As falhas anteriores foram todas do mesmo tipo:
 * cada peça passava isolada, mas a URL que o usuário via apontava para um
 * domínio errado, ou com https num endereço sem TLS, e o link não abria. Aqui a
 * verificação usa exatamente a URL que a interface mostra — não uma montada
 * pelo teste.
 *
 *   node test/fluxo.test.js
 */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const BASE = process.env.BASE || "http://localhost:3000";
const DESTINO = "https://exemplo-de-teste.invalido/pagina-final";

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
  const utils = require("../server/utils");
  const settings = require("../server/settings");
  const knex = require("../server/knex");

  await settings.load(true);

  const admin = await knex("users").where("role", "ADMIN").first();
  if (!admin) throw new Error("Nenhum administrador cadastrado. Acesse /create-admin.");
  const token = utils.signToken(admin);

  console.log("Servidor: " + BASE);
  console.log("Página de espera: " + (settings.get("interstitial_enabled") ? "ligada" : "desligada"));
  console.log("Anúncios: " + (settings.get("ads_enabled") ? "ligados" : "desligados") + "\n");

  let criado;

  try {
    // ------------------------------------------------- criação do link ----
    const res = await fetch(BASE + "/api/links", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "Cookie": "token=" + token,
      },
      body: new URLSearchParams({ target: DESTINO }).toString(),
    });

    criado = await res.json();
    checar("o link é criado", res.status === 201 || res.status === 200, "status " + res.status);
    checar("a resposta traz o endereço curto", !!criado.address, JSON.stringify(criado).slice(0, 120));

    // A URL que a interface mostra. É ela que o usuário copia — e era
    // justamente aqui que estava o defeito.
    const exibida = criado.link || utils.getShortURL(criado.address, null).url;
    console.log("\nURL que a interface exibe: " + exibida + "\n");

    // ------------------------------------------- a URL exibida é abrível ----
    let url;
    try {
      url = new URL(exibida);
    } catch {
      checar("a URL exibida é válida", false, exibida);
      return;
    }

    const esperado = new URL(BASE);
    checar(
      "a URL exibida aponta para este servidor",
      url.host === esperado.host,
      "exibida: " + url.host + " | servidor: " + esperado.host
    );

    checar(
      "o protocolo da URL exibida é alcançável",
      url.protocol === esperado.protocol,
      "exibida: " + url.protocol + " | servidor: " + esperado.protocol +
      " (https num endereço sem TLS não abre)"
    );

    // --------------------------------------- abrir como um navegador ----
    const clique = await fetch(exibida, {
      headers: { "Accept": "text/html,application/xhtml+xml", "User-Agent": UA },
      redirect: "manual",
    });

    const esperaLigada = !!settings.get("interstitial_enabled");

    if (esperaLigada) {
      checar("abrir o link curto devolve a página de espera", clique.status === 200, "status " + clique.status);

      const html = await clique.text();

      checar("a página tem o contador", /id="wait-counter"/.test(html));
      checar("o contador traz os segundos configurados", /data-seconds="\d+"/.test(html));
      checar("a página tem o botão de continuar", /id="wait-continue"/.test(html));
      checar(
        "o botão aponta para o destino",
        html.includes(DESTINO),
        "destino não encontrado no HTML"
      );
      checar("o destino é mostrado ao visitante", /class="wait-target"/.test(html));

      if (settings.get("ads_enabled")) {
        const q = require("../server/queries");
        const { head, porPosicao } = await q.adNetwork.getActiveByPosition();
        const naEspera = (porPosicao.intersticial_topo || []).concat(porPosicao.intersticial_meio || []);

        if (naEspera.length) {
          checar(
            "o código da rede de anúncio sai na página de espera",
            /class="ad-unit"/.test(html),
            "nenhum .ad-unit no HTML"
          );
        } else {
          console.log("  --    nenhuma rede marcada em posição da página de espera (nada a checar)");
        }

        if (head.length) {
          checar(
            "o script de inicialização da rede sai no <head>",
            html.slice(0, html.indexOf("</head>")).includes(head[0].slice(0, 40))
          );
        }
      }
    } else {
      checar(
        "abrir o link curto redireciona direto (página de espera desligada)",
        clique.status === 302,
        "status " + clique.status
      );
      checar("o redirecionamento vai para o destino", clique.headers.get("location") === DESTINO);
    }

    // ------------------------------------------ robô não vê a espera ----
    const robo = await fetch(exibida, {
      headers: {
        "Accept": "text/html",
        "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      },
      redirect: "manual",
    });
    checar(
      "robô recebe o redirecionamento direto, sem espera",
      robo.status === 302,
      "status " + robo.status
    );

    // ---------------------------------------- cliente de API vê o 302 ----
    const api = await fetch(exibida, {
      headers: { "Accept": "application/json" },
      redirect: "manual",
    });
    checar("cliente de API recebe 302, não HTML", api.status === 302, "status " + api.status);

    // ------------------------------------------- endereço inexistente ----
    const inexistente = await fetch(new URL("/nao-existe-mesmo-xyz", exibida).toString(), {
      headers: { "Accept": "text/html", "User-Agent": UA },
      redirect: "manual",
    });
    checar(
      "endereço inexistente vai para a página de 404",
      inexistente.status === 302 && /\/404/.test(inexistente.headers.get("location") || ""),
      "status " + inexistente.status + " location " + inexistente.headers.get("location")
    );

  } finally {
    const knexFinal = require("../server/knex");
    const n = await knexFinal("links").where("target", DESTINO).del();
    console.log("\nLinks de teste removidos: " + n);
    await knexFinal.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro na execução: " + (error.message || error));
  process.exitCode = 1;
});
