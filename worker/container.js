/**
 * Worker que publica o Linkify em Cloudflare Containers.
 *
 * Em Containers o app roda numa imagem Docker — o mesmo Dockerfile do projeto —
 * e cada instância fica ligada a um Durable Object, que é quem o Worker chama.
 * Este arquivo é a porta de entrada: recebe a requisição no domínio, decide se
 * responde do cache de borda e, quando precisa, encaminha para o container.
 *
 * Por que isto existe, em vez de rodar o app direto num Worker: o runtime dos
 * Workers não carrega módulo nativo (better_sqlite3), não tem sistema de
 * arquivos (os templates .hbs e a base do geoip são lidos do disco) e não abre
 * socket TCP (SMTP). O Containers resolve os três, porque é um Linux de verdade.
 *
 * ATENÇÃO — o banco de dados:
 * O disco de um container é efêmero: reinicie e os dados somem. NÃO use SQLite
 * aqui. Aponte DB_CLIENT=pg para um Postgres externo (a seção 3.11 do DEPLOY.md
 * explica como colocar o Hyperdrive da Cloudflare na frente dele). O único banco
 * SQL da própria Cloudflare é o D1, que não suporta transações — e este app usa
 * transação na contagem de cada clique.
 */
import { Container, getContainer } from "@cloudflare/containers";

export class LinkifyContainer extends Container {
  // precisa casar com o EXPOSE do Dockerfile
  defaultPort = 3000;

  // tempo sem requisição antes de a instância hibernar. Subir reduz partida a
  // frio e aumenta o custo; 10 minutos é um meio razoável para um encurtador.
  sleepAfter = "10m";

  onStart() {
    console.log("container do Linkify iniciado");
  }

  onStop() {
    console.log("container do Linkify parado");
  }

  onError(error) {
    console.error("erro no container:", error);
    // devolve algo legível em vez de uma página vazia
    return new Response(
      "O servidor está iniciando. Recarregue em alguns segundos.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
    );
  }
}

// Caminhos do próprio app: nunca são link curto. Mesma lista do worker de borda.
const RESERVADOS = new Set([
  "", "api", "login", "logout", "signup", "settings", "admin", "stats", "links",
  "create-admin", "create-user", "404", "banned", "report", "terms", "privacy",
  "cookies", "pricing", "reset-password", "resetpassword", "verify",
  "verify-email", "verifyemail", "link", "url-password", "url-info", "protected",
  "confirm-link-delete", "confirm-link-ban", "confirm-user-delete",
  "confirm-user-ban", "confirm-domain-delete", "confirm-domain-delete-admin",
  "confirm-domain-ban", "add-domain-form", "add-domain", "get-report-email",
  "get-support-email",
  "css", "fonts", "libs", "images", "scripts", "static",
  "robots.txt", "ads.txt", "sitemap.xml", "manifest.webmanifest", "favicon.ico",
]);

function ehLinkCurto(pathname) {
  const partes = pathname.split("/").filter(Boolean);
  if (partes.length !== 1) return false;
  if (RESERVADOS.has(partes[0].toLowerCase())) return false;
  return /^[A-Za-z0-9_-]{3,64}$/.test(partes[0]);
}

/**
 * Só cacheia redirecionamento para destino externo.
 *
 * Com a página de espera ligada o app responde 200 em HTML, e aí nada é
 * cacheado — a contagem e os anúncios precisam ser renderizados a cada visita.
 */
function podeCachear(resposta, urlPublica) {
  if (resposta.status !== 301 && resposta.status !== 302) return false;

  const destino = resposta.headers.get("Location");
  if (!destino) return false;

  try {
    const alvo = new URL(destino, urlPublica);
    if (alvo.host === new URL(urlPublica).host) return false;
    return alvo.protocol === "http:" || alvo.protocol === "https:";
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // uma instância só, identificada por nome fixo: o app guarda estado em
    // banco externo, então não há motivo para espalhar instâncias e multiplicar
    // conexões ao Postgres
    const container = getContainer(env.LINKIFY, "principal");

    // o que não é clique em link curto vai direto ao container
    if (request.method !== "GET" || !ehLinkCurto(url.pathname)) {
      return container.fetch(request);
    }

    const cache = caches.default;
    const chave = new Request(url.toString(), { method: "GET" });

    const emCache = await cache.match(chave);
    if (emCache) {
      // a origem não viu este clique; reporta em segundo plano para a
      // estatística não ficar furada
      ctx.waitUntil(container.fetch(request).catch(() => {}));

      const resposta = new Response(emCache.body, emCache);
      resposta.headers.set("X-Linkify-Edge", "HIT");
      return resposta;
    }

    const daOrigem = await container.fetch(request);

    if (!podeCachear(daOrigem, url.toString())) {
      const resposta = new Response(daOrigem.body, daOrigem);
      resposta.headers.set("X-Linkify-Edge", "BYPASS");
      return resposta;
    }

    const ttl = Number(env.CACHE_TTL || 60);
    const paraCache = new Response(daOrigem.body, daOrigem);
    paraCache.headers.set("Cache-Control", `public, max-age=0, s-maxage=${ttl}`);
    paraCache.headers.set("X-Linkify-Edge", "MISS");

    ctx.waitUntil(cache.put(chave, paraCache.clone()));
    return paraCache;
  },
};
