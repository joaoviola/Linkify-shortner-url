/**
 * Decide, em tempo real, qual domínio pode aparecer nos links encurtados.
 *
 * O problema que isto resolve é concreto. O painel deixa configurar um
 * "domínio padrão dos links". Se a pessoa digita ali um domínio que não aponta
 * para esta instalação — por engano, por teste, ou porque o DNS ainda não
 * propagou — todo link gerado passa a ser exibido com aquele endereço e
 * nenhum deles abre. O link curto deixa de ser curto: deixa de existir.
 *
 * A saída é não confiar no que está configurado e sim verificar. Este módulo
 * pergunta ao domínio configurado se ele é esta instalação, guarda a resposta
 * em memória e expõe uma leitura SÍNCRONA — porque quem consulta é
 * utils.getShortURL(), que roda em todo redirecionamento e não pode esperar
 * rede nem banco.
 *
 * Enquanto a resposta não chega, ou quando ela é negativa, o domínio usado é o
 * da própria plataforma. É um caminho que sempre funciona: é o endereço em que
 * o servidor está respondendo neste instante.
 */
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");

const env = require("./env");
const settings = require("./settings");

// quanto tempo esperar pela resposta do domínio antes de considerar que falhou
const TIMEOUT_MS = 4000;

// de quanto em quanto tempo reconferir; cobre o caso do DNS que propagou
// depois, sem exigir que a pessoa reinicie o servidor
const INTERVALO_MS = 10 * 60 * 1000;

/**
 * Identidade desta instalação.
 *
 * Verificar só se o domínio responde não basta: qualquer servidor do mundo
 * responde. O que precisa ser provado é que o domínio chega AQUI. Por isso o
 * /api/v2/health devolve este valor num cabeçalho e a verificação compara.
 *
 * Deriva do JWT_SECRET por hash, então é estável entre reinícios e entre
 * instâncias da mesma instalação, e não revela o segredo.
 */
const IDENTIDADE = crypto
  .createHash("sha256")
  .update(String(env.JWT_SECRET || "linkify"))
  .digest("hex")
  .slice(0, 16);

/**
 * Veredito atual sobre o domínio configurado.
 *   null          -> ainda não verificado
 *   "ok"          -> responde e é esta instalação; pode usar
 *   "outro_site"  -> responde, mas é outro servidor; NÃO usar
 *   "sem_resposta"-> não respondeu no tempo; NÃO usar
 */
let estado = { dominio: null, veredito: null, em: null, detalhe: null };

let verificando = false;

function dominioPlataforma() {
  return settings.get("main_domain") || env.DEFAULT_DOMAIN;
}

function dominioConfigurado() {
  return (settings.get("link_domain") || "").trim();
}

/**
 * O domínio que os links devem usar. Leitura síncrona, sem rede.
 *
 * Só devolve o domínio configurado quando a verificação confirmou que ele
 * chega até aqui. Em qualquer outra situação devolve o da plataforma — a
 * escolha é deliberadamente conservadora, porque um link exibido com o domínio
 * errado é um link perdido, e um link exibido com o domínio da plataforma
 * funciona sempre.
 */
function dominioParaLinks() {
  const configurado = dominioConfigurado();
  if (!configurado) return dominioPlataforma();

  if (estado.dominio === configurado && estado.veredito === "ok") {
    return configurado;
  }

  return dominioPlataforma();
}

/** Para o diagnóstico e para o painel explicarem a situação. */
function situacao() {
  return {
    configurado: dominioConfigurado(),
    plataforma: dominioPlataforma(),
    em_uso: dominioParaLinks(),
    veredito: estado.dominio === dominioConfigurado() ? estado.veredito : null,
    detalhe: estado.dominio === dominioConfigurado() ? estado.detalhe : null,
    verificado_em: estado.em,
  };
}

/**
 * Bate no /api/v2/health do domínio e confere a identidade no cabeçalho.
 *
 * Tenta https primeiro e cai para http: um domínio recém-apontado costuma
 * ainda não ter certificado, e nesse caso o que interessa saber é se o DNS
 * chega aqui — o certificado é um problema separado, relatado pelo diagnóstico.
 */
function perguntar(dominio, protocolo) {
  return new Promise(resolve => {
    const cliente = protocolo === "https" ? https : http;

    const req = cliente.request(
      {
        host: dominio.split(":")[0],
        port: dominio.includes(":")
          ? Number(dominio.split(":")[1])
          : protocolo === "https" ? 443 : 80,
        path: "/api/v2/health",
        method: "GET",
        timeout: TIMEOUT_MS,
        // certificado inválido não invalida o teste de DNS
        rejectUnauthorized: false,
        headers: { "User-Agent": "Linkify-verificacao-de-dominio" },
      },
      res => {
        const identidade = res.headers["x-linkify-install"];
        res.resume(); // descarta o corpo, libera o socket
        resolve({
          respondeu: true,
          identidade,
          status: res.statusCode,
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      resolve({ respondeu: false, erro: "tempo esgotado" });
    });
    req.on("error", erro => resolve({ respondeu: false, erro: erro.code || erro.message }));
    req.end();
  });
}

async function verificar() {
  if (verificando) return situacao();
  const dominio = dominioConfigurado();

  if (!dominio) {
    estado = { dominio: null, veredito: null, em: null, detalhe: null };
    return situacao();
  }

  // em desenvolvimento não há DNS público apontando para a máquina; verificar
  // só geraria alarme falso a cada reinício
  if (env.isDev && /^(localhost|127\.|0\.0\.0\.0)/.test(dominio)) {
    estado = { dominio, veredito: "ok", em: new Date(), detalhe: "ambiente local" };
    return situacao();
  }

  verificando = true;
  try {
    let r = await perguntar(dominio, "https");
    if (!r.respondeu) r = await perguntar(dominio, "http");

    if (!r.respondeu) {
      estado = {
        dominio,
        veredito: "sem_resposta",
        em: new Date(),
        detalhe: r.erro,
      };
    } else if (r.identidade && r.identidade === IDENTIDADE) {
      estado = { dominio, veredito: "ok", em: new Date(), detalhe: null };
    } else {
      estado = {
        dominio,
        veredito: "outro_site",
        em: new Date(),
        detalhe: r.identidade
          ? "respondeu outra instalação do Linkify"
          : "respondeu um servidor que não é este (HTTP " + r.status + ")",
      };
    }
  } finally {
    verificando = false;
  }

  return situacao();
}

/**
 * Agenda a verificação.
 *
 * `unref` para o timer não impedir o processo de encerrar — importa em
 * container, onde o SIGTERM precisa resultar em saída rápida.
 */
function iniciar() {
  verificar().catch(() => {});
  const timer = setInterval(() => verificar().catch(() => {}), INTERVALO_MS);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = {
  IDENTIDADE,
  dominioParaLinks,
  dominioPlataforma,
  situacao,
  verificar,
  iniciar,
};
