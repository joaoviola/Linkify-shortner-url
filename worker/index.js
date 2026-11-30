/**
 * Cloudflare Worker de borda do Linkify.
 *
 * O app em si NÃO roda aqui — é Express com módulo nativo e leitura de disco,
 * coisas que o runtime dos Workers não tem. Este Worker fica NA FRENTE da VPS e
 * faz uma coisa só, bem: devolver o redirecionamento do link curto a partir do
 * cache da Cloudflare, no data center mais perto do visitante.
 *
 * O que isso muda na prática
 * --------------------------
 * Sem o Worker, cada clique atravessa a internet até a sua VPS e volta.
 * Com o Worker, um clique em link já visto sai do data center local em poucos
 * milissegundos. É daí que vem a sensação de velocidade dos encurtadores
 * comerciais.
 *
 * Importante, para não criar expectativa errada: o Worker reduz a LATÊNCIA do
 * visitante, não o número de requisições na sua VPS. Como as estatísticas são do
 * app, todo clique servido do cache é comunicado à origem em segundo plano
 * (`ctx.waitUntil`), fora do caminho crítico. O visitante não espera por isso.
 *
 * Contagem de cliques: exata, sem duplicar
 * ---------------------------------------
 *   cache MISS -> a requisição vai à origem, que já conta o clique.
 *                 O Worker NÃO reporta de novo.
 *   cache HIT  -> a origem não foi consultada, então o Worker reporta uma vez.
 * Em qualquer caminho o clique é contado exatamente uma vez.
 *
 * O que nunca é cacheado
 * ----------------------
 * - qualquer coisa que não seja GET de link curto (painel, API, login, estáticos)
 * - link com senha (a origem devolve um formulário, não um redirecionamento)
 * - link bloqueado, inexistente ou expirado (a resposta aponta para o próprio
 *   site, e cachear isso deixaria um link morto preso na borda)
 */

// Caminhos do próprio app: nunca são link curto. Espelha utils.preservedURLs.
const RESERVADOS = new Set([
  "", "api", "login", "logout", "signup", "settings", "admin", "stats",
  "create-admin", "create-user", "404", "banned", "report", "terms", "privacy",
  "pricing", "reset-password", "resetpassword", "verify", "verify-email",
  "verifyemail", "link", "url-password", "url-info", "protected",
  "confirm-link-delete", "confirm-link-ban", "confirm-user-delete",
  "confirm-user-ban", "confirm-domain-delete", "confirm-domain-delete-admin",
  "confirm-domain-ban", "add-domain-form", "get-report-email",
  "get-support-email",
  // estáticos
  "css", "fonts", "libs", "images", "scripts", "static",
  "robots.txt", "ads.txt", "sitemap.xml", "manifest.webmanifest", "favicon.ico",
]);

/** Endereço de link curto: um único segmento, sem ponto, no alfabeto do app. */
export function ehLinkCurto(pathname) {
  const partes = pathname.split("/").filter(Boolean);
  if (partes.length !== 1) return false;

  const segmento = partes[0];
  if (RESERVADOS.has(segmento.toLowerCase())) return false;

  return /^[A-Za-z0-9_-]{3,64}$/.test(segmento);
}

/**
 * Monta a requisição para a origem.
 *
 * O runtime dos Workers proíbe reescrever o cabeçalho Host numa chamada de
 * saída: ele é sempre o host da URL chamada. Por isso o host público vai em
 * X-Forwarded-Host, que o app lê (utils.getRequestHost) para resolver domínios
 * personalizados. Sem isso, todo link de domínio próprio quebraria.
 */
export function requisicaoParaOrigem(request, env) {
  const url = new URL(request.url);
  const origem = new URL(env.ORIGIN);

  // preserva caminho e query, troca apenas o destino da conexão
  origem.pathname = url.pathname;
  origem.search = url.search;

  const headers = new Headers(request.headers);

  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));

  // IP real do visitante: alimenta o rate limit e as estatísticas por país
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) headers.set("X-Forwarded-For", ip);

  // a Cloudflare já resolve o país na borda; o app usa isto e dispensa o geoip
  const pais = request.cf?.country || request.headers.get("CF-IPCountry");
  if (pais) headers.set("CF-IPCountry", pais);

  // segredo compartilhado: a origem pode recusar quem não vem pelo Worker
  if (env.ORIGIN_SECRET) headers.set("X-Edge-Secret", env.ORIGIN_SECRET);

  return new Request(origem.toString(), {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual", // o 302 do link curto é a resposta, não para seguir
  });
}

/**
 * Só o redirecionamento para um destino EXTERNO vale cache.
 *
 * Um 302 apontando para o próprio site significa link bloqueado, inexistente ou
 * expirado — cachear isso prenderia um link morto na borda por todo o TTL.
 */
export function podeCachear(resposta, urlPublica) {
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

/**
 * Avisa a origem de um clique servido pelo cache, para as estatísticas não
 * ficarem furadas. Repassa o User-Agent original — sem ele o app trataria o
 * acesso como robô e descartaria a visita.
 */
async function reportarClique(request, env) {
  try {
    await fetch(requisicaoParaOrigem(request, env));
  } catch {
    // estatística perdida não justifica derrubar o redirecionamento do visitante
  }
}

export default {
  async fetch(request, env, ctx) {
    if (!env.ORIGIN) {
      return new Response(
        "Worker sem configuração: defina a variável ORIGIN no wrangler.toml.",
        { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } }
      );
    }

    const url = new URL(request.url);

    // tudo que não é clique em link curto passa direto, sem cache
    if (request.method !== "GET" || !ehLinkCurto(url.pathname)) {
      return fetch(requisicaoParaOrigem(request, env));
    }

    const cache = caches.default;
    const chave = new Request(url.toString(), { method: "GET" });

    const emCache = await cache.match(chave);
    if (emCache) {
      // a origem não viu este clique: reportar, fora do caminho crítico
      ctx.waitUntil(reportarClique(request, env));

      const resposta = new Response(emCache.body, emCache);
      resposta.headers.set("X-Linkify-Edge", "HIT");
      return resposta;
    }

    const daOrigem = await fetch(requisicaoParaOrigem(request, env));

    if (!podeCachear(daOrigem, url.toString())) {
      const resposta = new Response(daOrigem.body, daOrigem);
      resposta.headers.set("X-Linkify-Edge", "BYPASS");
      return resposta;
    }

    const ttl = Number(env.CACHE_TTL || 60);

    const paraCache = new Response(daOrigem.body, daOrigem);
    // s-maxage controla o cache da borda; max-age=0 evita que o navegador
    // guarde o redirecionamento e deixe de avisar a origem nos próximos cliques
    paraCache.headers.set("Cache-Control", `public, max-age=0, s-maxage=${ttl}`);
    paraCache.headers.set("X-Linkify-Edge", "MISS");

    ctx.waitUntil(cache.put(chave, paraCache.clone()));
    return paraCache;
  },
};
