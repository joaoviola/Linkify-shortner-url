const useragent = require("express-useragent").default;
const URL = require("node:url");

const { removeWww, getUseragentBrowser, getUseragentOS } = require("../utils");
const query = require("../queries");
const env = require("../env");

/**
 * Resolução de país por IP, carregada só se for usada.
 *
 * O geoip-lite traz 108 MB de bases .dat e as lê do disco. Isso é aceitável numa
 * VPS, mas inviabiliza plataformas serverless: o limite de bundle da Vercel é
 * bem menor, e em Cloudflare Workers não existe sistema de arquivos.
 *
 * Quando há um proxy na frente (Cloudflare, Vercel), o país já vem pronto no
 * cabeçalho da requisição e o geoip não é necessário. GEOIP_ENABLED=false
 * desliga a dependência sem perder a estatística nesse cenário.
 *
 * O require é tardio de propósito: num ambiente onde o módulo não foi instalado,
 * exigi-lo no topo derrubaria o app inteiro.
 */
let geoip = null;
let geoipTentado = false;

function lookupCountry(ip) {
  if (!env.GEOIP_ENABLED || !ip) return undefined;

  if (!geoipTentado) {
    geoipTentado = true;
    try {
      geoip = require("geoip-lite");
    } catch (error) {
      console.warn(
        "geoip-lite não está disponível; o país virá apenas do cabeçalho do proxy."
      );
    }
  }

  if (!geoip) return undefined;

  try {
    return geoip.lookup(ip)?.country;
  } catch {
    return undefined;
  }
}

module.exports = function({ data }) {
  const tasks = [];
  
  tasks.push(query.link.incrementVisit({ id:  data.link.id }));
  
  // the following line is for backward compatibility
  // used to send the whole header to get the user agent
  const userAgent = data.userAgent || data.headers?.["user-agent"];
  const agent = useragent.parse(userAgent);
  const browser = getUseragentBrowser(agent);
  const os = getUseragentOS(agent);
  const referrer = data.referrer && removeWww(URL.parse(data.referrer).hostname);
  // o país do cabeçalho do proxy tem prioridade: é mais confiável e não custa
  // consulta nenhuma
  const country =
    (data.country || lookupCountry(data.ip))?.slice(0, 2).toUpperCase() || "Unknown";

  tasks.push(
    query.visit.add({
      browser,
      country,
      os,
      link_id: data.link.id,
      user_id: data.link.user_id,
      referrer: (referrer && referrer.replace(/\./gi, "[dot]")) || "Direct"
    })
  );

  return Promise.all(tasks);
}
