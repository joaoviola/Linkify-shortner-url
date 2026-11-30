/**
 * Rastreamento das plataformas de anúncio: Meta, Google e TikTok.
 *
 * Duas metades que se completam:
 *
 *   No navegador — as tags que a plataforma manda colar. Disparam quando a
 *   página carrega. É o caminho normal, e é o que falha quando o visitante
 *   usa bloqueador de anúncios, navegador com proteção contra rastreamento,
 *   ou simplesmente fecha a página antes de o script baixar.
 *
 *   No servidor — a API de Conversões da Meta. O evento sai daqui, de
 *   máquina para máquina, sem passar pelo navegador. Nenhum bloqueador
 *   alcança. É por isso que a Meta recomenda usar as duas ao mesmo tempo.
 *
 * As duas metades mandam o MESMO event_id. A Meta usa esse identificador para
 * perceber que são o mesmo clique e contar uma vez só — sem ele, todo clique
 * que passasse pelos dois caminhos seria contado em dobro, e o custo por
 * conversão apareceria pela metade do real.
 */
const crypto = require("node:crypto");

const settings = require("./settings");

/** Versão da Graph API usada nas chamadas de conversão. */
const GRAPH = "v21.0";

function ligado() {
  return !!settings.get("pixel_enabled");
}

/** Escapa o que vai dentro de uma string JavaScript na tag. */
function js(valor) {
  return String(valor || "").replace(/[\\'"<>\r\n]/g, "");
}

/**
 * Identificador único do clique, compartilhado entre navegador e servidor.
 *
 * Precisa ser o mesmo nos dois lados para a Meta juntar os eventos. Não é
 * aleatório puro: deriva do link, do visitante e do minuto, para que as duas
 * metades cheguem ao mesmo valor sem precisarem conversar entre si.
 */
function idDoEvento(req, address) {
  const minuto = Math.floor(Date.now() / 60000);
  return crypto
    .createHash("sha256")
    .update([address, req.ip, req.headers["user-agent"] || "", minuto].join("|"))
    .digest("hex")
    .slice(0, 32);
}

/**
 * As tags que vão no <head>.
 *
 * Devolve string vazia quando o rastreamento está desligado ou quando não há
 * identificador nenhum — uma tag vazia carregaria script de terceiro à toa e
 * ainda apareceria como pedido falhando no console.
 */
function tags(req, address) {
  if (!ligado()) return "";

  const fb = js(settings.get("fb_pixel_id"));
  const ads = js(settings.get("google_ads_id"));
  const ga4 = js(settings.get("ga4_id"));
  const tiktok = js(settings.get("tiktok_pixel_id"));
  const rotulo = js(settings.get("google_ads_label"));

  if (!fb && !ads && !ga4 && !tiktok) return "";

  const eventId = address ? idDoEvento(req, address) : "";
  const partes = [];

  // ------------------------------------------------------------- Meta ---
  if (fb) {
    partes.push(`<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${fb}');
fbq('track','PageView'${eventId ? `,{},{eventID:'${eventId}'}` : ""});
</script>`);
  }

  // ------------------------------------------------- Google Ads e GA4 ---
  const gid = ads || ga4;
  if (gid) {
    partes.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${gid}"></script>
<script>
window.dataLayer=window.dataLayer||[];
function gtag(){dataLayer.push(arguments);}
gtag('js',new Date());
${ga4 ? `gtag('config','${ga4}');` : ""}
${ads ? `gtag('config','${ads}');` : ""}
${ads && rotulo ? `gtag('event','conversion',{'send_to':'${ads}/${rotulo}'});` : ""}
</script>`);
  }

  // ----------------------------------------------------------- TikTok ---
  if (tiktok) {
    partes.push(`<script>
!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];
ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];
ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};
for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);
ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};
ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";
ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;
ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";
o.async=!0;o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];
a.parentNode.insertBefore(o,a)};
ttq.load('${tiktok}');ttq.page();
}(window,document,'ttq');
</script>`);
  }

  return partes.join("\n");
}

/**
 * Dispara a conversão pelo lado do servidor (API de Conversões da Meta).
 *
 * Roda em segundo plano: o visitante não pode esperar uma chamada à Meta para
 * ser redirecionado. Uma falha aqui é registrada e esquecida — perder um
 * evento de estatística nunca pode impedir um link de abrir.
 */
async function conversaoMeta(req, address) {
  if (!ligado()) return { enviado: false, motivo: "rastreamento desligado" };

  const pixel = settings.get("fb_pixel_id");
  const token = settings.get("fb_capi_token");
  if (!pixel || !token) return { enviado: false, motivo: "sem pixel ou token" };

  const corpo = {
    data: [
      {
        event_name: "PageView",
        event_time: Math.floor(Date.now() / 1000),
        event_id: idDoEvento(req, address),
        action_source: "website",
        event_source_url: req.protocol + "://" + req.get("host") + "/" + address,
        user_data: {
          // A Meta exige o IP e o user-agent em claro — são o que ela usa
          // para casar o evento com a pessoa. Nenhum dado pessoal além
          // desses dois sai daqui: não enviamos e-mail, telefone nem nome.
          client_ip_address: req.ip,
          client_user_agent: req.headers["user-agent"] || "",
          // identificadores de clique de anúncio, quando vêm na URL
          ...(req.query.fbclid && { fbc: "fb.1." + Date.now() + "." + req.query.fbclid }),
        },
      },
    ],
    ...(settings.get("fb_test_code") && { test_event_code: settings.get("fb_test_code") }),
  };

  const url =
    "https://graph.facebook.com/" + GRAPH + "/" + pixel +
    "/events?access_token=" + encodeURIComponent(token);

  try {
    // tempo curto: isto roda em segundo plano, mas não pode ficar segurando
    // um socket indefinidamente se a Meta não responder
    const controle = AbortSignal.timeout(5000);

    const resposta = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: controle,
    });

    const dados = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      console.warn(
        "API de Conversões recusou o evento:",
        (dados.error && dados.error.message) || resposta.status
      );
      return { enviado: false, motivo: (dados.error && dados.error.message) || String(resposta.status) };
    }

    return { enviado: true, recebidos: dados.events_received };
  } catch (error) {
    console.warn("Falha ao enviar conversão para a Meta:", error.message);
    return { enviado: false, motivo: error.message };
  }
}

/** Dispara o que for possível no servidor, sem travar a resposta. */
function registrarClique(req, address) {
  if (!ligado()) return;
  conversaoMeta(req, address).catch(() => {});
}

module.exports = {
  ligado,
  tags,
  idDoEvento,
  conversaoMeta,
  registrarClique,
};
