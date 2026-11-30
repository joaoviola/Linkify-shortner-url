const { differenceInDays, differenceInHours, differenceInMonths, differenceInMilliseconds, addDays, subHours, subDays, subMonths, subYears, format } = require("date-fns");
const { customAlphabet } = require("nanoid");
const crypto = require("node:crypto");
const JWT = require("jsonwebtoken");
const path = require("node:path");
const fs = require("node:fs");
const hbs = require("hbs");
const ms = require("ms");

const { ROLES } = require("../consts");
const settings = require("../settings");
const dominio = require("../dominio");
const knexUtils = require("./knex");
const knex = require("../knex");
const env = require("../env");

const nanoid = customAlphabet(env.LINK_CUSTOM_ALPHABET, env.LINK_LENGTH);

class CustomError extends Error {
  constructor(message, statusCode, data) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode ?? 500;
    this.data = data;
  }
}

const urlRegex = /^(?:(?:(?:https?|ftp):)?\/\/)(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z0-9\u00a1-\uffff][a-z0-9\u00a1-\uffff_-]{0,62})?[a-z0-9\u00a1-\uffff]\.)+(?:[a-z\u00a1-\uffff]{2,}\.?))(?::\d{2,5})?(?:[/?#]\S*)?$/i;

const charsNeedEscapeInRegExp = ".$*+?()[]{}|^-";
const customAlphabetEscaped = env.LINK_CUSTOM_ALPHABET
  .split("").map(c => charsNeedEscapeInRegExp.includes(c) ? "\\" + c : c).join("");
const customAlphabetRegex = new RegExp(`^[${customAlphabetEscaped}_-]+$`);
const customAddressRegex = new RegExp("^[a-zA-Z0-9-_]+$");

function isAdmin(user) {
  return user.role === ROLES.ADMIN;
}

function signToken(user) {
  return JWT.sign(
      {
        iss: "ApiAuth",
        sub: user.id,
        iat: parseInt((new Date().getTime() / 1000).toFixed(0)),
        exp: parseInt((addDays(new Date(), 7).getTime() / 1000).toFixed(0))
      },
      env.JWT_SECRET
    )
}

function setToken(res, token) {
  /**
   * `secure` marca o cookie como "só por https". O navegador então DESCARTA o
   * cookie numa conexão http — e sem cookie de sessão não há como ficar
   * logado: entrar parece funcionar e a pessoa volta deslogada, sem erro.
   *
   * Era o que acontecia em qualquer instalação em produção servida por http:
   * ambiente de teste, VPS antes de emitir o certificado, ou acesso por IP.
   * Agora a trava acompanha a conexão real, não só o NODE_ENV.
   */
  const host = res.req && (res.req.headers["x-forwarded-host"] || res.req.headers.host);
  const porHttps =
    (res.req && res.req.secure) ||
    (res.req && res.req.headers["x-forwarded-proto"] === "https") ||
    (env.isProd && !semTLS(host));

  res.cookie("token", token, {
    maxAge: 1000 * 60 * 60 * 24 * 7, // expire after seven days
    httpOnly: true,
    secure: !!porHttps,
    sameSite: "Lax"
  });
}

function deleteCurrentToken(res) {
  res.clearCookie("token", { httpOnly: true, secure: env.isProd });
}

function generateRandomPassword() {
  // 24-64 characters.
  const length = Math.floor(Math.random() * 41 ) + 24;
  return [...crypto.randomBytes(length)].map(byte => String.fromCharCode((byte % 93) + 33)).join("");
}

/**
 * Gera um endereço curto livre.
 *
 * Três mudanças em relação à versão original, que fazia uma recursão sem limite:
 *
 * 1. Número máximo de tentativas. A recursão infinita travava o processo quando
 *    o alfabeto saturava — improvável, mas o custo de errar é o app inteiro.
 * 2. O endereço cresce um caractere a cada bloco de tentativas falhas. Com o
 *    espaço quase cheio, insistir no mesmo tamanho não resolveria nunca.
 * 3. Checar-e-inserir continua sendo uma corrida: duas requisições simultâneas
 *    podem achar o mesmo endereço livre. O que fecha essa janela é o índice
 *    único no banco (migração 20261127093000) e o tratamento de conflito em
 *    query.link.create, não esta função.
 */
async function generateId(query, domain_id) {
  const MAX_TENTATIVAS = 15;
  const TENTATIVAS_POR_TAMANHO = 5;

  for (let tentativa = 0; tentativa < MAX_TENTATIVAS; tentativa++) {
    // a cada 5 falhas, aumenta um caractere
    const extra = Math.floor(tentativa / TENTATIVAS_POR_TAMANHO);
    const address = extra > 0
      ? customAlphabet(env.LINK_CUSTOM_ALPHABET, env.LINK_LENGTH + extra)()
      : nanoid();

    const link = await query.link.find({ address, domain_id });
    if (!link) return address;
  }

  throw new CustomError(
    "Não foi possível gerar um endereço livre. Tente novamente.",
    503
  );
}

function addProtocol(url) {
  const hasProtocol = /^(\w+:|\/\/)/.test(url);
  return hasProtocol ? url : "http://" + url;
}

function getSiteURL() {
  const protocol = !env.isDev ? "https://" : "http://";
  return `${protocol}${env.DEFAULT_DOMAIN}`;
}

/**
 * Domínio que o visitante digitou, já sem "www.".
 *
 * Não serve ler req.headers.host direto: atrás de um proxy esse cabeçalho é o
 * host da conexão com o proxy, não o do visitante. Com o Cloudflare Worker na
 * frente isso é inevitável — o runtime dos Workers proíbe reescrever Host numa
 * chamada de saída, então o host público chega em X-Forwarded-Host.
 *
 * Só confia no cabeçalho quando TRUST_PROXY está ligado; sem proxy, qualquer
 * visitante poderia forjá-lo e se passar por um domínio personalizado de outro.
 */
function getRequestHost(req) {
  const forwarded = env.TRUST_PROXY && req.headers["x-forwarded-host"];
  // um proxy encadeado pode enviar uma lista; o primeiro é o host original
  const host = forwarded ? String(forwarded).split(",")[0].trim() : req.headers.host;
  return removeWww(host);
}

/**
 * País do visitante, quando a plataforma na frente já resolveu.
 *
 * Cada provedor usa um nome de cabeçalho diferente. Tendo um deles, a consulta
 * ao geoip-lite é dispensada — o que importa em serverless, onde os 108 MB de
 * base do geoip não cabem no bundle.
 */
function getRequestCountry(req) {
  const country =
    req.get("cf-ipcountry") ||        // Cloudflare
    req.get("x-vercel-ip-country") || // Vercel
    req.get("fly-client-ip-country") || // Fly.io
    req.get("x-country-code");        // alguns balanceadores

  // a Cloudflare usa "XX" para país desconhecido e "T1" para rede Tor
  if (!country || country === "XX" || country === "T1") return undefined;

  return country;
}

/**
 * Endereços sem TLS possível: localhost, loopback e IP cru.
 *
 * Nenhum deles tem certificado, então um link https nesses casos não abre no
 * navegador — dá erro de conexão, que a pessoa lê como "o link não funciona".
 */
function semTLS(host) {
  const semPorta = String(host || "").split(":")[0];
  return (
    semPorta === "localhost" ||
    semPorta === "127.0.0.1" ||
    semPorta === "0.0.0.0" ||
    semPorta === "[::1]" ||
    semPorta.endsWith(".local") ||
    semPorta.endsWith(".localhost") ||
    // IPv4 puro
    /^\d{1,3}(\.\d{1,3}){3}$/.test(semPorta)
  );
}

function getShortURL(address, domain) {
  // leitura síncrona do cache de configurações: esta função roda em todo
  // redirecionamento, não dá para consultar o banco aqui
  const forceHttps = settings.get("force_https");

  /**
   * O domínio padrão não vem direto da configuração: vem de server/dominio.js,
   * que só libera o domínio configurado depois de confirmar que ele chega a
   * esta instalação. Um domínio digitado por engano, ou com DNS ainda não
   * propagado, é descartado em silêncio e o link sai pelo domínio da
   * plataforma — que é onde o servidor está respondendo, logo sempre abre.
   *
   * Sem isso, configurar o domínio errado transformava todo link curto do site
   * numa página inexistente, sem aviso nenhum.
   */
  const fallbackDomain = dominio.dominioParaLinks() || env.DEFAULT_DOMAIN;

  const host = domain || fallbackDomain;

  /**
   * Antes a condição era `(forceHttps || !domain) && !env.isDev`. O `!domain`
   * forçava https em todo link do domínio padrão, ignorando a configuração — e
   * em localhost isso produzia "https://localhost:3000/abc", que o navegador
   * não consegue abrir, porque não há TLS na porta.
   *
   * Agora quem decide é a configuração, com uma exceção automática: endereço
   * sem TLS possível (localhost, IP) sempre sai http, independente do que
   * estiver marcado. Assim um ambiente de teste nunca gera link morto.
   */
  const protocol = forceHttps && !semTLS(host) ? "https://" : "http://";

  const link = `${host}/${address}`;
  const url = `${protocol}${link}`;
  return { address, link, url };
}

/**
 * Dados estruturados (JSON-LD) da página inicial.
 *
 * Três esquemas, cada um com um ganho concreto na busca:
 *   WebSite + SearchAction -> habilita a caixa de busca do site no Google
 *   WebApplication         -> informa categoria e que é gratuito
 *   FAQPage                -> habilita o bloco de perguntas no resultado
 *
 * JSON.stringify já escapa o conteúdo, mas "</" dentro de uma string encerraria
 * o <script> no parser do navegador — por isso a substituição no fim.
 */
function structuredData({ site_name, base, faq }) {
  const blocos = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: site_name,
      url: base,
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: base + "/?target={search_term_string}",
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: site_name,
      url: base,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      offers: { "@type": "Offer", price: "0", priceCurrency: "BRL" },
    },
  ];

  if (faq && faq.length) {
    blocos.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(item => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    });
  }

  const html = blocos
    .map(b => '<script type="application/ld+json">' +
      JSON.stringify(b).replace(/<\//g, "<\\/") +
      "</script>")
    .join("\n  ");

  return new hbs.handlebars.SafeString(html);
}

function statsObjectToArray(obj) {
  const objToArr = (key) =>
    Array.from(Object.keys(obj[key]))
      .map((name) => ({
        name,
        value: obj[key][name]
      }))
      .sort((a, b) => b.value - a.value);
  
  return {
    browser: objToArr("browser"),
    os: objToArr("os"),
    country: objToArr("country"),
    referrer: objToArr("referrer")
  };
}

function getDifferenceFunction(type) {
  if (type === "lastDay") return differenceInHours;
  if (type === "lastWeek") return differenceInDays;
  if (type === "lastMonth") return differenceInDays;
  if (type === "lastYear") return differenceInMonths;
  throw new Error("Unknown type.");
}

function parseDatetime(date) {
  // because postgres and mysql return date, sqlite returns formatted iso 8601 string in utc
  return date instanceof Date ? date : new Date(date + "Z");
}

function parseTimestamps(item) {
  return {
    created_at: parseDatetime(item.created_at),
    updated_at: parseDatetime(item.updated_at),
  }
}

function dateToUTC(date) {
  const dateUTC = date instanceof Date ? date.toISOString() : new Date(date).toISOString();

  // format the utc date in 'YYYY-MM-DD hh:mm:ss' for SQLite
  if (knex.isSQLite) {
    return dateUTC.substring(0, 10) + " " + dateUTC.substring(11, 19);
  }
  
  // mysql doesn't save time in utc, so format the date in local timezone instead
  if (knex.isMySQL) {
    return format(new Date(date), "yyyy-MM-dd HH:mm:ss");
  }
  
  // return unformatted utc string for postgres
  return dateUTC;
}

function getStatsPeriods(now) {
  return [
    ["lastDay", subHours(now, 24)],
    ["lastWeek", subDays(now, 7)],
    ["lastMonth", subDays(now, 30)],
    ["lastYear", subMonths(now, 12)],
  ]
}

const preservedURLs = [
  "login",
  "logout",
  "create-admin",
  "404",
  "settings",
  "admin",
  "stats",
  "signup",
  "banned",
  "report",
  "reset-password",
  "resetpassword",
  "verify-email",
  "verifyemail",
  "verify",
  "terms",
  "confirm-link-delete",
  "confirm-link-ban",
  "confirm-user-delete",
  "confirm-user-ban",
  "create-user",
  "confirm-domain-delete-admin",
  "confirm-domain-ban",
  "add-domain-form",
  "confirm-domain-delete",
  "get-report-email",
  "get-support-email",
  "link",
  "links",
  "privacy",
  "cookies",
  "admin",
  "url-password",
  "url-info",
  "api",
  "static",
  "images",
  "privacy",
  "protected",
  "css",
  "fonts",
  "libs",
  "pricing"
];

function parseBooleanQuery(query) {
  if (query === "true" || query === true) return true;
  if (query === "false" || query === false) return false;
  return undefined;
}

function getInitStats() {
  return Object.create({
    browser: {
      chrome: 0,
      edge: 0,
      firefox: 0,
      ie: 0,
      opera: 0,
      other: 0,
      safari: 0
    },
    os: {
      android: 0,
      ios: 0,
      linux: 0,
      macos: 0,
      other: 0,
      windows: 0
    },
    country: {},
    referrer: {}
  });
}

// format date to relative date
const MINUTE = 60,
      HOUR = MINUTE * 60,
      DAY = HOUR * 24,
      WEEK = DAY * 7,
      MONTH = DAY * 30,
      YEAR = DAY * 365;
// singular e plural de cada unidade, em português
const UNIDADES = {
  segundo: ["segundo", "segundos"],
  minuto: ["minuto", "minutos"],
  hora: ["hora", "horas"],
  dia: ["dia", "dias"],
  semana: ["semana", "semanas"],
  mes: ["mês", "meses"],
  ano: ["ano", "anos"],
};

function plural(unidade, quantidade) {
  const [um, varios] = UNIDADES[unidade];
  return quantidade === 1 ? um : varios;
}

function getTimeAgo(dateString) {
  const date = new Date(dateString);
  const secondsAgo = Math.round((Date.now() - Number(date)) / 1000);

  if (secondsAgo < MINUTE) {
    return `há ${secondsAgo} ${plural("segundo", secondsAgo)}`;
  }

  let divisor;
  let unit = "";

  if (secondsAgo < HOUR) {
    [divisor, unit] = [MINUTE, "minuto"];
  } else if (secondsAgo < DAY) {
    [divisor, unit] = [HOUR, "hora"];
  } else if (secondsAgo < WEEK) {
    [divisor, unit] = [DAY, "dia"];
  } else if (secondsAgo < MONTH) {
    [divisor, unit] = [WEEK, "semana"];
  } else if (secondsAgo < YEAR) {
    [divisor, unit] = [MONTH, "mes"];
  } else {
    [divisor, unit] = [YEAR, "ano"];
  }

  const count = Math.floor(secondsAgo / divisor);
  return `há ${count} ${plural(unit, count)}`;
}

/**
 * Traduz a saída do pacote "ms" ("2 days", "5 hours"), usada no prazo de
 * expiração dos links. O ms não tem suporte a idioma, então a troca é feita
 * depois, nas unidades que ele emite.
 */
function traduzirDuracao(texto) {
  if (!texto) return texto;
  const de_para = {
    milliseconds: "milissegundos", millisecond: "milissegundo",
    seconds: "segundos", second: "segundo",
    minutes: "minutos", minute: "minuto",
    hours: "horas", hour: "hora",
    days: "dias", day: "dia",
    weeks: "semanas", week: "semana",
    months: "meses", month: "mês",
    years: "anos", year: "ano",
  };
  return String(texto).replace(
    /\b(milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/g,
    m => de_para[m] || m
  );
}


const sanitize = {
  domain: domain => ({
    ...domain,
    ...parseTimestamps(domain),
    id: domain.uuid,
    banned: !!domain.banned,
    homepage: domain.homepage || env.DEFAULT_DOMAIN,
    uuid: undefined,
    user_id: undefined,
    banned_by_id: undefined
  }),
  link: link => {
    const timestamps = parseTimestamps(link);
    return {
      ...link,
      ...timestamps,
      banned_by_id: undefined,
      domain_id: undefined,
      user_id: undefined,
      uuid: undefined,
      banned: !!link.banned,
      id: link.uuid,
      password: !!link.password,
      link: getShortURL(link.address, link.domain).url,
    }
  },
  link_html: link => {
    const timestamps = parseTimestamps(link);
    return {
      ...link,
      ...timestamps,
      banned_by_id: undefined,
      domain_id: undefined,
      user_id: undefined,
      uuid: undefined,
      banned: !!link.banned,
      id: link.uuid,
      relative_created_at: getTimeAgo(timestamps.created_at),
      relative_expire_in: link.expire_in && traduzirDuracao(ms(differenceInMilliseconds(parseDatetime(link.expire_in), new Date()), { long: true })),
      password: !!link.password,
      visit_count: link.visit_count.toLocaleString("pt-BR"),
      link: getShortURL(link.address, link.domain),
    }
  },
  link_admin: link => {
    const timestamps = parseTimestamps(link);
    return {
      ...link,
      ...timestamps,
      domain: link.domain || env.DEFAULT_DOMAIN,
      id: link.uuid,
      relative_created_at: getTimeAgo(timestamps.created_at),
      relative_expire_in: link.expire_in && traduzirDuracao(ms(differenceInMilliseconds(parseDatetime(link.expire_in), new Date()), { long: true })),
      password: !!link.password,
      visit_count: link.visit_count.toLocaleString("pt-BR"),
      link: getShortURL(link.address, link.domain)
    }
  },
  user_admin: user => {
    const timestamps = parseTimestamps(user);
    return {
      ...user,
      ...timestamps,
      links_count: (user.links_count ?? 0).toLocaleString("pt-BR"),
      relative_created_at: getTimeAgo(timestamps.created_at),
      relative_updated_at: getTimeAgo(timestamps.updated_at),
    }
  },
  domain_admin: domain => {
    const timestamps = parseTimestamps(domain);
    return {
      ...domain,
      ...timestamps,
      links_count: (domain.links_count ?? 0).toLocaleString("pt-BR"),
      relative_created_at: getTimeAgo(timestamps.created_at),
      relative_updated_at: getTimeAgo(timestamps.updated_at),
    }
  }
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function removeWww(host) {
  return host?.replace("www.", "");
};

/**
 * @param { ReturnType<import("express-useragent").default["parse"]> } agent
 * @returns {string}
 */
function getUseragentBrowser(agent) {
  if (agent.isIE) 
    return "ie";
  else if (agent.isFirefox)
    return "firefox";
  else if (agent.isChrome)
    return "chrome";
  else if (agent.isOpera)
    return "opera";
  else if (agent.isEdge)
    return "edge";
  else
    return "other";
}

/**
 * @param { ReturnType<import("express-useragent").default["parse"]> } agent
 * @returns {string}
 */
function getUseragentOS(agent) {
  if (agent.isWindows)
    return "windows";
  else if (agent.isMac && agent.isDesktop)
    return "macos";
  else if (agent.isiPhone || agent.isiPad || agent.isiPod)
    return "ios";
  else if (agent.isMac && agent.isMobile)
    return "ios";
  else if (agent.isAndroid)
    return "android";
  else if (agent.isLinux)
    return "linux";
  else
    return "other";
}

function registerHandlebarsHelpers() {
  /**
   * Tradução dentro dos templates: {{t "home.titulo"}}
   *
   * O idioma não é passado em cada chamada — vem de res.locals.idioma, que o
   * Handlebars entrega em options.data.root. Assim um template não precisa
   * repetir o idioma em dezenas de lugares e não há como esquecer de um.
   */
  hbs.registerHelper("t", function(chave, options) {
    const raiz = (options && options.data && options.data.root) || {};
    return require("../i18n").t(chave, raiz.idioma);
  });

  hbs.registerHelper("ifEquals", function(arg1, arg2, options) {
    return (arg1 === arg2) ? options.fn(this) : options.inverse(this);
  });

  hbs.registerHelper("json", function(context) {
    return JSON.stringify(context);
  });

  // Operadores lógicos para as views. O Handlebars não tem nenhum, e sem eles
  // a única saída é aninhar #if/#unless ou duplicar bloco — o que já aconteceu
  // no menu lateral, onde uma seção precisa saber se vai ter algum item dentro.
  // Os argumentos finais do Handlebars (o objeto de options) são descartados.
  hbs.registerHelper("or", function() {
    const args = Array.prototype.slice.call(arguments, 0, -1);
    return args.some(Boolean);
  });

  hbs.registerHelper("and", function() {
    const args = Array.prototype.slice.call(arguments, 0, -1);
    return args.every(Boolean);
  });

  hbs.registerHelper("not", function(value) {
    return !value;
  });

  // "a lista contém este valor?" — usado para marcar as caixas de posição de
  // uma rede de anúncio, que agora pode ocupar várias posições ao mesmo tempo
  hbs.registerHelper("includes", function(list, value) {
    if (!list) return false;
    if (Array.isArray(list)) return list.includes(value);
    return String(list).split(",").map(s => s.trim()).includes(value);
  });

  // Converte um texto puro em parágrafos HTML, separando nas linhas em branco.
  // Usado nos termos de uso, que o admin escreve como texto corrido no painel.
  // O conteúdo é escapado antes de virar HTML: o campo é só do admin, mas não há
  // motivo para aceitar marcação ali, e escapar evita que um "<" quebre a página.
  hbs.registerHelper("paragraphs", function(text) {
    if (!text) return "";
    const escaped = hbs.handlebars.Utils.escapeExpression(String(text));
    const html = escaped
      .split(/(?:\r?\n){2,}/)
      .map(block => block.trim())
      .filter(Boolean)
      .map(block => "<p>" + block.replace(/\r?\n/g, "<br />") + "</p>")
      .join("\n");
    return new hbs.handlebars.SafeString(html);
  });
  
  const blocks = {};

  hbs.registerHelper("extend", function(name, context) {
      let block = blocks[name];
      if (!block) {
          block = blocks[name] = [];
      }
      block.push(context.fn(this));
  });

  hbs.registerHelper("block", function(name) {
      const val = (blocks[name] || []).join("\n");
      blocks[name] = [];
      return val;
  });
  hbs.registerPartials(path.join(__dirname, "../views/partials"), function (err) {});
  const customPartialsPath = path.join(__dirname, "../../custom/views/partials");
  const customPartialsExist = fs.existsSync(customPartialsPath);
  if (customPartialsExist) {
    hbs.registerPartials(customPartialsPath, function (err) {});
  }
}

// grab custom styles file name from the custom/css folder
const custom_css_file_names = [];
const customCSSPath = path.join(__dirname, "../../custom/css");
const customCSSExists = fs.existsSync(customCSSPath);
if (customCSSExists) {
  fs.readdir(customCSSPath, function(error, files) {
    if (error) {
      console.warn("Could not read the custom CSS folder:", error);
    } else {
      files.forEach(function(file_name) {
        custom_css_file_names.push(file_name);
      });
    }
  })
}

function getCustomCSSFileNames() {
  return custom_css_file_names;
}

module.exports = {
  addProtocol,
  customAddressRegex,
  customAlphabetRegex,
  CustomError,
  dateToUTC,
  deleteCurrentToken,
  generateId,
  generateRandomPassword,
  getCustomCSSFileNames,
  getDifferenceFunction,
  getInitStats,
  getRequestCountry,
  getRequestHost,
  getShortURL,
  semTLS,
  getSiteURL,
  getStatsPeriods,
  getUseragentBrowser,
  getUseragentOS,
  isAdmin,
  parseBooleanQuery,
  parseDatetime,
  parseTimestamps,
  preservedURLs,
  registerHandlebarsHelpers,
  removeWww,
  sanitize,
  setToken,
  signToken,
  sleep,
  statsObjectToArray,
  structuredData,
  urlRegex,
  ...knexUtils,
}
