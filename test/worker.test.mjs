/**
 * Testa a lógica de decisão do Cloudflare Worker de borda.
 *
 *   node test/worker.test.js
 *
 * Não sobe um Worker de verdade: exercita as funções puras que decidem o que é
 * link curto, o que pode ir para o cache e quais cabeçalhos chegam à origem.
 * Request, Response, Headers e URL são globais no Node 18+, os mesmos nomes do
 * runtime dos Workers, então as funções rodam sem adaptação.
 */
import { ehLinkCurto, podeCachear, requisicaoParaOrigem } from "../worker/index.js";

let passou = 0;
let falhou = 0;

function checar(descricao, condicao, detalhe) {
  if (condicao) {
    passou++;
    console.log("  OK    " + descricao);
  } else {
    falhou++;
    console.log(" FALHA  " + descricao + (detalhe ? "  -> " + detalhe : ""));
  }
}

console.log("Reconhecimento de link curto:");

for (const caminho of ["/abc123", "/XQLquy", "/meu-link", "/meu_link", "/aBc"]) {
  checar("trata " + caminho + " como link curto", ehLinkCurto(caminho) === true);
}

for (const caminho of [
  "/",
  "/login",
  "/admin",
  "/admin/settings",
  "/api/links",
  "/settings",
  "/stats",
  "/robots.txt",
  "/ads.txt",
  "/sitemap.xml",
  "/css/styles.css",
  "/images/logo.png",
  "/link/edit/abc",
  "/ab",
  "/arquivo.zip",
]) {
  checar("NÃO trata " + caminho + " como link curto", ehLinkCurto(caminho) === false);
}

console.log("\nDecisão de cache:");

const paginaPublica = "https://links.exemplo.com/abc123";

checar(
  "cacheia 302 para destino externo",
  podeCachear(
    new Response(null, { status: 302, headers: { Location: "https://destino.exemplo/pagina" } }),
    paginaPublica
  ) === true
);

checar(
  "cacheia 301 para destino externo",
  podeCachear(
    new Response(null, { status: 301, headers: { Location: "https://destino.exemplo/" } }),
    paginaPublica
  ) === true
);

checar(
  "NÃO cacheia redirecionamento para o próprio site (link bloqueado/inexistente)",
  podeCachear(
    new Response(null, { status: 302, headers: { Location: "https://links.exemplo.com/banned" } }),
    paginaPublica
  ) === false
);

checar(
  "NÃO cacheia redirecionamento relativo (aponta para o próprio site)",
  podeCachear(
    new Response(null, { status: 302, headers: { Location: "/404" } }),
    paginaPublica
  ) === false
);

checar(
  "NÃO cacheia 200 (link com senha devolve formulário)",
  podeCachear(new Response("<form>", { status: 200 }), paginaPublica) === false
);

checar(
  "NÃO cacheia 404",
  podeCachear(new Response(null, { status: 404 }), paginaPublica) === false
);

checar(
  "NÃO cacheia 302 sem Location",
  podeCachear(new Response(null, { status: 302 }), paginaPublica) === false
);

checar(
  "NÃO cacheia destino com esquema estranho (javascript:)",
  podeCachear(
    new Response(null, { status: 302, headers: { Location: "javascript:alert(1)" } }),
    paginaPublica
  ) === false
);

console.log("\nCabeçalhos enviados à origem:");

const env = {
  ORIGIN: "https://origin.exemplo.com",
  ORIGIN_SECRET: "segredo-de-teste",
};

const entrada = new Request("https://links.exemplo.com/abc123?utm=x", {
  method: "GET",
  headers: {
    "CF-Connecting-IP": "203.0.113.7",
    "CF-IPCountry": "BR",
    "User-Agent": "Mozilla/5.0 (Teste)",
    "Referer": "https://google.com/",
  },
});

const saida = requisicaoParaOrigem(entrada, env);
const urlSaida = new URL(saida.url);

checar("conecta na origem configurada", urlSaida.host === "origin.exemplo.com", urlSaida.host);
checar("preserva o caminho", urlSaida.pathname === "/abc123", urlSaida.pathname);
checar("preserva a query", urlSaida.search === "?utm=x", urlSaida.search);
checar(
  "envia o host público em X-Forwarded-Host (domínios personalizados dependem disso)",
  saida.headers.get("X-Forwarded-Host") === "links.exemplo.com",
  saida.headers.get("X-Forwarded-Host")
);
checar(
  "repassa o IP do visitante em X-Forwarded-For",
  saida.headers.get("X-Forwarded-For") === "203.0.113.7",
  saida.headers.get("X-Forwarded-For")
);
checar(
  "mantém o país resolvido na borda",
  saida.headers.get("CF-IPCountry") === "BR"
);
checar(
  "mantém o User-Agent original (sem ele o app descartaria a visita como robô)",
  saida.headers.get("User-Agent") === "Mozilla/5.0 (Teste)"
);
checar(
  "mantém o referenciador, usado nas estatísticas",
  saida.headers.get("Referer") === "https://google.com/"
);
checar(
  "envia o segredo compartilhado quando configurado",
  saida.headers.get("X-Edge-Secret") === "segredo-de-teste"
);
checar(
  "não segue o redirecionamento automaticamente",
  saida.redirect === "manual",
  saida.redirect
);

const semSegredo = requisicaoParaOrigem(entrada, { ORIGIN: env.ORIGIN });
checar(
  "não envia o cabeçalho de segredo quando não há segredo",
  semSegredo.headers.get("X-Edge-Secret") === null
);

console.log("\n" + passou + " passaram, " + falhou + " falharam.");
process.exit(falhou > 0 ? 1 : 0);
