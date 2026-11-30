/**
 * Prova que o relatório de um link identifica o país de cada clique.
 *
 * O país só aparecia pintado num mapa-múndi, sem lista, sem nome e sem contar
 * as visitas que o servidor não conseguiu localizar.
 *
 *   node test/relatorio.test.js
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

const NAVEGADOR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Tira as tags de um pedaço de HTML, para comparar só o texto. */
function texto(html) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function main() {
  const settings = require("../server/settings");
  const knex = require("../server/knex");
  const utils = require("../server/utils");
  await settings.load(true);

  const admin = await knex("users").where("role", "ADMIN").first();
  if (!admin) throw new Error("Nenhum administrador cadastrado. Acesse /create-admin.");
  const token = utils.signToken(admin);

  console.log("Servidor: " + BASE + "\n");

  let uuid;

  try {
    console.log("Unidade: tradução do código de país");

    const paises = require("../server/utils/paises");
    checar("BR vira Brasil", paises.nomeDoPais("BR") === "Brasil");
    checar("código vazio vira Não identificado", paises.nomeDoPais("") === "Não identificado");
    checar('"unknown" vira Não identificado', paises.nomeDoPais("unknown") === "Não identificado");
    checar("BR tem bandeira", paises.bandeira("BR") === "🇧🇷");

    // a lista chega em duas formas no projeto; as duas precisam funcionar
    const comoArray = paises.listar([{ name: "br", value: 2 }, { name: "us", value: 1 }]);
    const comoObjeto = paises.listar({ br: 2, us: 1 });
    checar("aceita a lista no formato [{name,value}]", comoArray.length === 2,
      JSON.stringify(comoArray.map(p => p.nome)));
    checar("aceita a lista no formato {codigo: n}", comoObjeto.length === 2);
    checar("as duas formas dão o mesmo resultado",
      JSON.stringify(comoArray) === JSON.stringify(comoObjeto));

    const ordenada = paises.listar([
      { name: "unknown", value: 50 }, { name: "br", value: 2 }, { name: "pt", value: 9 },
    ]);
    checar("ordena por cliques", ordenada[0].nome === "Portugal", ordenada[0].nome);
    checar("Não identificado vai para o fim, mesmo sendo o maior",
      ordenada[ordenada.length - 1].desconhecido === true);
    checar("país sem clique nenhum não entra na lista",
      paises.listar([{ name: "br", value: 0 }]).length === 0);

    console.log("\nFim a fim: cliques de países diferentes aparecem no relatório");

    const criar = await fetch(BASE + "/api/v2/links", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "token=" + token,
      },
      body: JSON.stringify({ target: "https://example.com/relatorio-de-teste" }),
    });
    const link = await criar.json();
    uuid = link.id;
    checar("o link de teste foi criado", !!link.address, JSON.stringify(link).slice(0, 120));

    // cf-ipcountry é o cabeçalho que a Cloudflare põe; é assim que o país
    // chega em produção, sem consultar o geoip
    const cliques = ["BR", "BR", "PT", null];
    for (const pais of cliques) {
      await fetch(BASE + "/" + link.address, {
        headers: {
          Accept: "text/html",
          "User-Agent": NAVEGADOR,
          ...(pais ? { "cf-ipcountry": pais } : {}),
        },
      });
    }

    // a visita é gravada por uma fila; dá um instante para ela drenar
    await new Promise(r => setTimeout(r, 1200));

    const res = await fetch(BASE + "/api/links/" + uuid + "/stats", {
      headers: { Accept: "text/html", "HX-Request": "true", Cookie: "token=" + token },
    });
    const html = await res.text();

    const tabelas = html.match(/<table class="paises[^"]*" data-period="(\w+)">[\s\S]*?<\/table>/g) || [];
    checar("há uma tabela de países por período", tabelas.length === 4, tabelas.length + " tabela(s)");

    const dia = tabelas.find(t => t.includes('data-period="day"')) || "";
    const conteudo = texto(dia);

    checar("o Brasil aparece com nome", conteudo.includes("Brasil"), conteudo.slice(0, 160));
    checar("Portugal aparece com nome", conteudo.includes("Portugal"));
    checar("a visita sem país vira Não identificado", conteudo.includes("Não identificado"));
    checar("a tabela traz a porcentagem", /%/.test(conteudo));
    checar("a bandeira do Brasil aparece", dia.includes("🇧🇷"));
    checar("só a tabela do dia começa visível",
      !dia.includes('class="paises hidden"'));
    checar("as outras três começam ocultas, como os gráficos",
      tabelas.filter(t => t.includes("paises hidden")).length === 3);

  } finally {
    if (uuid) {
      const alvo = await knex("links").where("uuid", uuid).first();
      if (alvo) {
        await knex("visits").where("link_id", alvo.id).del();
        await knex("links").where("id", alvo.id).del();
      }
    }
    console.log("\nLink de teste removido.");
    await knex.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
