/**
 * Prova que as telas respondem, que criar conta funciona de ponta a ponta e
 * que o rastreamento aparece na tela sem precisar recarregar.
 *
 * Defeitos concretos que este arquivo tranca:
 *
 *   1. A tela de estatísticas usava "load once": montava os gráficos uma vez
 *      e parava. Quem abria as estatísticas, clicava no próprio link noutra
 *      aba e voltava via os mesmos números — e concluía, com razão, que o
 *      rastreamento não funcionava. Os cliques eram gravados; a tela é que
 *      nunca ia buscá-los de novo.
 *   2. O cadastro era recusado em bloco sem SMTP configurado, com
 *      "Requisição não permitida" e sem dizer o motivo.
 *   3. O token assinado no cadastro saía sem "sub" — query.user.add devolve o
 *      que foi enviado ao banco, não a linha gravada, e o id é do banco. A
 *      resposta era 201, o cookie era gravado, e a pessoa seguia deslogada.
 *   4. O cookie de sessão ia marcado como "só https" por causa do NODE_ENV e
 *      não da conexão, então em servidor sem HTTPS o navegador o descartava.
 *
 *   node test/telas.test.js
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

async function main() {
  const settings = require("../server/settings");
  const knex = require("../server/knex");
  const utils = require("../server/utils");
  await settings.load(true);

  const admin = await knex("users").where("role", "ADMIN").first();
  const tokenAdmin = utils.signToken(admin);

  console.log("Servidor: " + BASE + "\n");

  const criados = [];
  let uuid;

  try {
    console.log("As telas respondem:");

    for (const caminho of ["/", "/login", "/terms", "/privacy", "/cookies"]) {
      const r = await fetch(BASE + caminho, {
        redirect: "manual",
        headers: { Accept: "text/html" },
      });
      checar(caminho + " responde", r.status < 400, "status " + r.status);
    }

    const home = await (await fetch(BASE + "/", { headers: { Accept: "text/html" } })).text();
    checar("a home usa a folha de estilo do projeto", home.includes("/css/styles.css"));
    checar("a home não busca nada em CDN externa",
      !/https?:\/\/(cdn\.|fonts\.googleapis|fonts\.gstatic)/.test(home));
    checar("a home traz as quatro vantagens",
      (home.match(/class="landing-feature"/g) || []).length === 4);
    checar("a home traz as perguntas frequentes",
      (home.match(/<summary[\s>]/g) || []).length >= 5);

    console.log("\nCriar conta funciona de ponta a ponta:");

    const email = "teste-telas-" + Date.now() + "@exemplo.com";
    criados.push(email);

    const cadastro = await fetch(BASE + "/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Fulano de Teste", email, password: "senhaforte123" }),
    });

    checar("o cadastro responde 201", cadastro.status === 201, "status " + cadastro.status);

    const setCookie = cadastro.headers.get("set-cookie") || "";
    checar("a sessão vem no cookie", /token=/.test(setCookie));
    checar("em http o cookie NÃO vem marcado como Secure",
      !/;\s*Secure/i.test(setCookie),
      "com Secure em http o navegador descarta e ninguém fica logado");

    const token = (setCookie.match(/token=([^;]+)/) || [])[1];
    const payload = token && JSON.parse(
      Buffer.from(token.split(".")[1], "base64").toString("utf-8")
    );
    checar("o token identifica o usuário (sub)", !!(payload && payload.sub), JSON.stringify(payload));

    const salvo = await knex("users").where("email", email).first();
    checar("a conta existe no banco", !!salvo);
    checar("sem SMTP a conta nasce ativa",
      settings.get("mail_enabled") ? true : !!(salvo && salvo.verified));

    const painel = await fetch(BASE + "/", {
      headers: { Accept: "text/html", Cookie: "token=" + token },
    });
    const htmlPainel = await painel.text();
    checar("com a sessão, o painel abre", htmlPainel.includes("Meu painel"));
    checar("o painel tem o menu lateral do app", htmlPainel.includes('class="app-shell"'));

    console.log("\nO painel acompanha os cliques sem recarregar:");

    checar("a tabela de links se atualiza em intervalo",
      htmlPainel.includes("every 15s"),
      "sem isso a lista congela no estado em que a página abriu");

    const resumo = await fetch(BASE + "/api/links/resumo", {
      headers: { Accept: "text/html", Cookie: "token=" + tokenAdmin },
    });
    checar("a rota do resumo responde", resumo.status === 200, "status " + resumo.status);
    const htmlResumo = await resumo.text();
    checar("o resumo traz os quatro cartões",
      (htmlResumo.match(/class="dash-card"/g) || []).length === 4);

    console.log("\nA tela de estatísticas acompanha sozinha (o defeito relatado):");

    const telaStats = await (await fetch(BASE + "/stats?id=x", {
      headers: { Accept: "text/html", Cookie: "token=" + tokenAdmin },
    })).text();

    checar("as estatísticas se atualizam em intervalo",
      /every 15s/.test(telaStats),
      'com "load once" a tela monta uma vez e nunca mais busca os cliques novos');

    console.log("\nPaís e origem chegam ao relatório:");

    const criar = await fetch(BASE + "/api/v2/links", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "token=" + tokenAdmin },
      body: JSON.stringify({ target: "https://example.com/origem-do-clique" }),
    });
    const link = await criar.json();
    uuid = link.id;

    for (const pais of ["BR", "BR", "PT"]) {
      await fetch(BASE + "/" + link.address, {
        headers: {
          Accept: "text/html",
          "User-Agent": NAVEGADOR,
          "cf-ipcountry": pais,
          Referer: "https://www.instagram.com/alguem",
        },
      });
    }
    await new Promise(r => setTimeout(r, 1300));

    const relatorio = await (await fetch(BASE + "/api/links/" + uuid + "/stats", {
      headers: { Accept: "text/html", "HX-Request": "true", Cookie: "token=" + tokenAdmin },
    })).text();

    checar("o país vem com nome e bandeira", /Brasil/.test(relatorio) && /🇧🇷/.test(relatorio));
    checar("o segundo país também aparece", /Portugal/.test(relatorio));
    checar("a origem do clique é registrada",
      /instagram/.test(relatorio),
      "o site que encaminhou o visitante não chegou ao relatório");
    checar("o mapa recebe os dados por período",
      /class="map"[\s\S]{0,400}data-day=/.test(relatorio));

    console.log("\nA visão geral mostra de onde vêm os cliques:");

    const visao = await (await fetch(BASE + "/api/links/origem", {
      headers: { Accept: "text/html", Cookie: "token=" + tokenAdmin },
    })).text();

    checar("o bloco de origem responde", visao.includes("De onde vêm os cliques"));
    checar("o país vem com nome por extenso", /Brasil/.test(visao));
    checar("a bandeira acompanha o nome", /\u{1F1E7}\u{1F1F7}/u.test(visao));
    checar("tem a barra de proporção", /origem-barra-fill/.test(visao));
    checar("o não identificado é separado dos países reais",
      !/Não identificado/.test(visao) || /origem-item-indefinido/.test(visao));

    /**
     * Clique sem país: a tela precisa explicar, em vez de parecer quebrada.
     *
     * Reaproveita a conta criada mais acima em vez de criar outra. O cadastro
     * aceita 5 por minuto e por endereço; criar uma segunda conta aqui
     * devolvia 400, o token vinha vazio e TODAS as checagens seguintes
     * falhavam em cascata — por um limite de proteção, não por defeito.
     */
    const linkLocal = await (await fetch(BASE + "/api/v2/links", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "token=" + token },
      body: JSON.stringify({ target: "https://example.com/clique-local" }),
    })).json();

    checar("a conta de teste cria um link", !!linkLocal.address,
      JSON.stringify(linkLocal).slice(0, 120));

    // sem cabeçalho de país e com IP de loopback: é o que acontece ao testar
    // pelo próprio computador
    await fetch(BASE + "/" + linkLocal.address, {
      headers: { Accept: "text/html", "User-Agent": NAVEGADOR },
    });
    // a visita e gravada por uma fila; da tempo de ela drenar antes de ler
    await new Promise(r => setTimeout(r, 2600));

    const visaoLocal = await (await fetch(BASE + "/api/links/origem", {
      headers: { Accept: "text/html", Cookie: "token=" + token },
    })).text();

    // normaliza os espacos antes de comparar: no HTML a frase quebra em tres
    // linhas pela indentacao do template, e um regex com a frase contigua nao
    // casa — reprovava um texto que estava la
    const textoLocal = visaoLocal.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

    checar("sem país identificado, a tela explica o motivo",
      /rede local não pertence a país nenhum/.test(textoLocal),
      "recebido: " + textoLocal.trim().slice(0, 150));

    // o painel precisa ter pelo menos um link para o bloco existir; por isso
    // usa o do admin, que tem histórico
    const painelComLinks = await (await fetch(BASE + "/", {
      headers: { Accept: "text/html", Cookie: "token=" + tokenAdmin },
    })).text();

    checar("a visão geral se atualiza sozinha",
      /every 15s/.test(painelComLinks) && /api\/links\/origem/.test(painelComLinks),
      "sem isso o bloco congela no estado em que a página abriu");

    console.log("\nO menu lateral aponta para rotas que existem:");

    const enderecos = [...htmlPainel.matchAll(/<a href="(\/[^"#?]*)/g)]
      .map(m => m[1])
      .filter(h => h !== "/" && h !== "/logout");

    for (const endereco of [...new Set(enderecos)]) {
      const r = await fetch(BASE + endereco, {
        redirect: "manual",
        headers: { Accept: "text/html", Cookie: "token=" + tokenAdmin },
      });
      checar("  " + endereco, r.status < 400, "status " + r.status);
    }

  } finally {
    const knexFim = require("../server/knex");
    if (uuid) {
      const alvo = await knexFim("links").where("uuid", uuid).first();
      if (alvo) {
        await knexFim("visits").where("link_id", alvo.id).del();
        await knexFim("links").where("id", alvo.id).del();
      }
    }
    for (const email of criados) {
      const u = await knexFim("users").where("email", email).first();
      if (u) {
        await knexFim("links").where("user_id", u.id).del();
        await knexFim("users").where("id", u.id).del();
      }
    }
    console.log("\nDados de teste removidos.");
    await knexFim.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
