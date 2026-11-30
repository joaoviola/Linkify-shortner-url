const { differenceInSeconds } = require("date-fns");
const promisify = require("node:util").promisify;
const bcrypt = require("bcryptjs");
const { isbot } = require("isbot");
const URL = require("node:url");
const dns = require("node:dns");

const validators = require("./validators.handler");
const siteSettings = require("../settings");
const { listar: listarPaises } = require("../utils/paises");
const pixels = require("../pixels");
const map = require("../utils/map.json");
const transporter = require("../mail");
const query = require("../queries");
const queue = require("../queues");
const utils = require("../utils");
const env = require("../env");

const CustomError = utils.CustomError;
const dnsLookup = promisify(dns.lookup);

/**
 * Violação de índice único, em qualquer um dos três bancos suportados.
 * Cada driver informa de um jeito diferente, e não há código padrão.
 */
function isUniqueViolation(error) {
  if (!error) return false;

  const code = error.code || "";
  const message = error.message || "";

  return (
    code === "SQLITE_CONSTRAINT_UNIQUE" ||  // better-sqlite3
    code === "SQLITE_CONSTRAINT" ||         // sqlite3
    code === "23505" ||                      // postgres
    code === "ER_DUP_ENTRY" ||               // mysql
    /unique constraint|duplicate entry|unique failed/i.test(message)
  );
}

async function get(req, res) {
  const { limit, skip } = req.context;
  const search = req.query.search;
  const userId = req.user.id;

  const match = {
    user_id: userId
  };

  const [data, total] = await Promise.all([
    query.link.get(match, { limit, search, skip }),
    query.link.total(match, { search })
  ]);

  if (req.isHTML) {
    // Barra proporcional ao link mais acessado da página, para dar a leitura
    // visual de quais links performam melhor sem precisar abrir as
    // estatísticas de cada um. A escala é só da página atual — um gráfico real
    // por linha exigiria uma consulta de visitas por link, ou seja, uma
    // consulta por linha da tabela.
    const maior = data.reduce((max, link) => Math.max(max, link.visit_count || 0), 0);

    res.render("partials/links/table", {
      total,
      limit,
      skip,
      links: data.map(function (link) {
        return {
          ...utils.sanitize.link_html(link),
          visit_bar: maior > 0 ? Math.round((link.visit_count / maior) * 100) : 0,
        };
      }),
    })
    return;
  }

  return res.send({
    total,
    limit,
    skip,
    data: data.map(utils.sanitize.link),
  });
};

async function getAdmin(req, res) {
  const { limit, skip } = req.context;
  const search = req.query.search;
  const user = req.query.user;
  let domain = req.query.domain;
  const banned = utils.parseBooleanQuery(req.query.banned);
  const anonymous = utils.parseBooleanQuery(req.query.anonymous);
  const has_domain = utils.parseBooleanQuery(req.query.has_domain);
  
  const match = {
    ...(banned !== undefined && { banned }),
    ...(anonymous !== undefined && { user_id: [anonymous ? "is" : "is not", null] }),
    ...(has_domain !== undefined && { domain_id: [has_domain ? "is not" : "is", null] }),
  };
  
  // if domain is equal to the defualt domain,
  // it means admins is looking for links with the defualt domain (no custom user domain)
  if (domain === env.DEFAULT_DOMAIN) {
    domain = undefined;
    match.domain_id = null;
  }
  
  const [data, total] = await Promise.all([
    query.link.getAdmin(match, { limit, search, user, domain, skip }),
    query.link.totalAdmin(match, { search, user, domain })
  ]);

  const links = data.map(utils.sanitize.link_admin);

  if (req.isHTML) {
    res.render("partials/admin/links/table", {
      total,
      total_formatted: total.toLocaleString("pt-BR"),
      limit,
      skip,
      links,
    })
    return;
  }

  return res.send({
    total,
    limit,
    skip,
    data: links,
  });
};

async function create(req, res) {
  const { reuse, password, customurl, description, target, fetched_domain, expire_in } = req.body;
  const domain_id = fetched_domain ? fetched_domain.id : null;
  
  const targetDomain = utils.removeWww(URL.parse(target).hostname);
  
  const tasks = await Promise.all([
    reuse &&
      query.link.find({
        target,
        user_id: req.user.id,
        domain_id
      }),
    customurl &&
      query.link.find({
        address: customurl,
        domain_id
      }),
    !customurl && utils.generateId(query, domain_id),
    validators.bannedDomain(targetDomain),
    validators.bannedHost(targetDomain)
  ]);
  
  // if "reuse" is true, try to return
  // the existent URL without creating one
  if (tasks[0]) {
    return res.json(utils.sanitize.link(tasks[0]));
  }

  // Sem "reuse", o link novo é criado de qualquer forma — dois links para o
  // mesmo destino são legítimos (campanhas diferentes, estatísticas separadas).
  // Mas vale avisar que já existe outro, para a pessoa não achar que perdeu o
  // anterior nem duplicar sem querer.
  const anterior = req.user
    ? await query.link.find({ target, user_id: req.user.id, domain_id })
    : null;
  
  // Check if custom link already exists
  if (tasks[1]) {
    const error = "Este endereço personalizado já está em uso.";
    res.locals.errors = { customurl: error };
    throw new CustomError(error);
  }

  // Create new link
  //
  // O índice único no banco (migração 20261127093000) é o que realmente
  // garante endereços distintos. Duas requisições simultâneas podem passar pela
  // verificação acima e só uma sobrevive ao insert; aqui a perdedora recebe um
  // endereço novo em vez de um erro de banco na cara do usuário.
  const address = customurl || tasks[2];
  let link;

  try {
    link = await query.link.create({
      password,
      address,
      domain_id,
      description,
      target,
      expire_in,
      user_id: req.user && req.user.id
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;

    // endereço escolhido pelo usuário: o conflito é informação para ele
    if (customurl) {
      const message = "Este endereço personalizado já está em uso.";
      res.locals.errors = { customurl: message };
      throw new CustomError(message);
    }

    // endereço gerado: tenta outro, uma vez
    link = await query.link.create({
      password,
      address: await utils.generateId(query, domain_id),
      domain_id,
      description,
      target,
      expire_in,
      user_id: req.user && req.user.id
    });
  }

  link.domain = fetched_domain?.address;
  
  if (req.isHTML) {
    res.setHeader("HX-Trigger", "reloadMainTable");
    const shortURL = utils.getShortURL(link.address, link.domain);
    return res.render("partials/shortener", {
      link: shortURL.link,
      url: shortURL.url,
      // avisa quando o mesmo destino já tinha um link; o novo é criado de
      // qualquer forma, mas a pessoa fica sabendo que existe outro
      ja_existia: anterior && utils.getShortURL(anterior.address, anterior.domain).link,
    });
  }
  
  return res
    .status(201)
    .send(utils.sanitize.link({ ...link }));
}

async function edit(req, res) {
  const link = await query.link.find({
    uuid: req.params.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });

  if (!link) {
    throw new CustomError("Link não encontrado.");
  }

  let isChanged = false;
  [
    [req.body.address, "address"], 
    [req.body.target, "target"], 
    [req.body.description, "description"], 
    [req.body.expire_in, "expire_in"], 
    [req.body.password, "password"]
  ].forEach(([value, name]) => {
    if (!value) {
      if (name === "password" && link.password) 
        req.body.password = null;
      else {
        delete req.body[name];
        return;
      }
    }
    if (value === link[name] && name !== "password") {
      delete req.body[name];
      return;
    }
    if (name === "expire_in" && link.expire_in)
      if (Math.abs(differenceInSeconds(utils.parseDatetime(value), utils.parseDatetime(link.expire_in))) < 60)
          return;
    if (name === "password")
      if (value && value.replace(/•/ig, "").length === 0) {
        delete req.body.password;
        return;
      }
    isChanged = true;
  });

  if (!isChanged) {
    throw new CustomError("Altere pelo menos um campo.");
  }

  const { address, target, description, expire_in, password } = req.body;
  
  const targetDomain = target && utils.removeWww(URL.parse(target).hostname);
  const domain_id = link.domain_id || null;

  const tasks = await Promise.all([
    address &&
      query.link.find({
        address,
        domain_id
      }),
    target && validators.bannedDomain(targetDomain),
    target && validators.bannedHost(targetDomain)
  ]);

  // Check if custom link already exists
  if (tasks[0]) {
    const error = "Este endereço personalizado já está em uso.";
    res.locals.errors = { address: error };
    throw new CustomError("Este endereço personalizado já está em uso.");
  }

  // Update link
  const [updatedLink] = await query.link.update(
    {
      id: link.id
    },
    {
      ...(address && { address }),
      ...(description && { description }),
      ...(target && { target }),
      ...(expire_in && { expire_in }),
      ...((password || password === null) && { password })
    }
  );

  if (req.isHTML) {
    res.render("partials/links/edit", {
      swap_oob: true,
      success: "Link atualizado.",
      ...utils.sanitize.link_html({ ...updatedLink }),
    });
    return;
  }

  return res.status(200).send(utils.sanitize.link({ ...updatedLink }));
};

async function editAdmin(req, res) {
  const link = await query.link.find({
    uuid: req.params.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });

  if (!link) {
    throw new CustomError("Link não encontrado.");
  }

  let isChanged = false;
  [
    [req.body.address, "address"], 
    [req.body.target, "target"], 
    [req.body.description, "description"], 
    [req.body.expire_in, "expire_in"], 
    [req.body.password, "password"]
  ].forEach(([value, name]) => {
    if (!value) {
      if (name === "password" && link.password) 
        req.body.password = null;
      else {
        delete req.body[name];
        return;
      }
    }
    if (value === link[name] && name !== "password") {
      delete req.body[name];
      return;
    }
    if (name === "expire_in" && link.expire_in)
      if (Math.abs(differenceInSeconds(utils.parseDatetime(value), utils.parseDatetime(link.expire_in))) < 60)
          return;
    if (name === "password")
      if (value && value.replace(/•/ig, "").length === 0) {
        delete req.body.password;
        return;
      }
    isChanged = true;
  });

  if (!isChanged) {
    throw new CustomError("Altere pelo menos um campo.");
  }

  const { address, target, description, expire_in, password } = req.body;
  
  const targetDomain = target && utils.removeWww(URL.parse(target).hostname);
  const domain_id = link.domain_id || null;

  const tasks = await Promise.all([
    address &&
      query.link.find({
        address,
        domain_id
      }),
    target && validators.bannedDomain(targetDomain),
    target && validators.bannedHost(targetDomain)
  ]);

  // Check if custom link already exists
  if (tasks[0]) {
    const error = "Este endereço personalizado já está em uso.";
    res.locals.errors = { address: error };
    throw new CustomError("Este endereço personalizado já está em uso.");
  }

  // Update link
  const [updatedLink] = await query.link.update(
    {
      id: link.id
    },
    {
      ...(address && { address }),
      ...(description && { description }),
      ...(target && { target }),
      ...(expire_in && { expire_in }),
      ...((password || password === null) && { password })
    }
  );

  if (req.isHTML) {
    res.render("partials/admin/links/edit", {
      swap_oob: true,
      success: "Link atualizado.",
      ...utils.sanitize.link_admin({ ...updatedLink }),
    });
    return;
  }

  return res.status(200).send(utils.sanitize.link({ ...updatedLink }));
};

async function remove(req, res) {
  const { error, isRemoved, link } = await query.link.remove({
    uuid: req.params.id,
    ...(!req.user.admin && { user_id: req.user.id })
  });

  if (!isRemoved) {
    const messsage = error || "Não foi possível excluir o link.";
    throw new CustomError(messsage);
  }

  if (req.isHTML) {
    res.setHeader("HX-Reswap", "outerHTML");
    res.setHeader("HX-Trigger", "reloadMainTable");
    res.render("partials/links/dialog/delete_success", {
      link: utils.getShortURL(link.address, link.domain).link,
    });
    return;
  }

  return res
    .status(200)
    .send({ message: "Link excluído." });
};

async function report(req, res) {
  const { link } = req.body;

  await transporter.sendReportEmail(link);

  if (req.isHTML) {
    res.render("partials/report/form", {
      message: "Denúncia recebida. Vamos analisar em breve."
    });
    return;
  }
  
  return res
    .status(200)
    .send({ message: "Obrigado pela denúncia. Vamos analisar em breve." });
};

async function ban(req, res) {
  const { id } = req.params;

  const update = {
    banned_by_id: req.user.id,
    banned: true
  };

  // 1. check if link exists
  const link = await query.link.find({ uuid: id });

  if (!link) {
    throw new CustomError("Nenhum link encontrado.", 400);
  }

  if (link.banned) {
    throw new CustomError("Este link já está bloqueado.", 400);
  }

  const tasks = [];

  // 2. ban link
  tasks.push(query.link.update({ uuid: id }, update));

  const domain = utils.removeWww(URL.parse(link.target).hostname);

  // 3. ban target's domain
  if (req.body.domain) {
    tasks.push(query.domain.add({ ...update, address: domain }));
  }

  // 4. ban target's host
  if (req.body.host) {
    const dnsRes = await dnsLookup(domain).catch(() => {
      throw new CustomError("Não foi possível consultar o DNS.");
    });
    const host = dnsRes?.address;
    tasks.push(query.host.add({ ...update, address: host }));
  }

  // 5. ban link owner
  if (req.body.user && link.user_id) {
    tasks.push(query.user.update({ id: link.user_id }, update));
  }

  // 6. ban all of owner's links
  if (req.body.userLinks && link.user_id) {
    tasks.push(query.link.update({ user_id: link.user_id }, update));
  }

  // 7. wait for all tasks to finish
  await Promise.all(tasks).catch((err) => {
    throw new CustomError("Não foi possível bloquear os registros.");
  });

  // 8. send response
  if (req.isHTML) {
    res.setHeader("HX-Reswap", "outerHTML");
    res.setHeader("HX-Trigger", "reloadMainTable");
    res.render("partials/links/dialog/ban_success", {
      link: utils.getShortURL(link.address, link.domain).link,
    });
    return;
  }

  return res.status(200).send({ message: "Link bloqueado." });
};

async function redirect(req, res, next) {
  const isPreservedUrl = utils.preservedURLs.some(
    item => item === req.path.replace("/", "")
  );

  if (isPreservedUrl) return next();

  // 1. If custom domain, get domain info
  const host = utils.getRequestHost(req);
  const domain =
    host !== env.DEFAULT_DOMAIN
      ? await query.domain.find({ address: host })
      : null;

  // 2. Get link
  const address = req.params.id.replace("+", "");
  const link = await query.link.find({
    address,
    domain_id: domain ? domain.id : null
  });

  // 3. When no link, if has domain redirect to domain's homepage
  // otherwise redirect to 404
  if (!link) {
    return res.redirect(domain?.homepage || "/404");
  }

  // 4. If link is banned, redirect to banned page.
  if (link.banned) {
    return res.redirect("/banned");
  }

  // 5. If wants to see link info, then redirect
  const isRequestingInfo = /.*\+$/gi.test(req.params.id);
  if (isRequestingInfo && !link.password) {
    if (req.isHTML) {
      res.render("url_info", { 
        title: "Short link information",
        target: link.target,
        link: utils.getShortURL(link.address, link.domain).link
      });
      return;
    }
    return res.send({ target: link.target });
  }

  // 6. If link is protected, redirect to password page
  if (link.password) {
    if ("authorization" in req.headers) {
      const auth = req.headers.authorization;
      const firstSpace = auth.indexOf(" ");
      if (firstSpace !== -1) {
        const method = auth.slice(0, firstSpace);
        const payload = auth.slice(firstSpace + 1);
        if (method === "Basic") {
          const decoded = Buffer.from(payload, "base64").toString("utf8");
          const colon = decoded.indexOf(":");
          if (colon !== -1) {
            const password = decoded.slice(colon + 1);
            const matches = await bcrypt.compare(password, link.password);
            if (matches) return res.redirect(link.target);
          }
        }
      }
    }
    res.render("protected", {
      title: "Protected short link",
      id: link.uuid
    });
    return;
  }

  // 7. Create link visit
  const isBot = isbot(req.headers["user-agent"]);
  if (link.user_id && !isBot) {
    queue.visit.add({
      userAgent: req.headers["user-agent"],
      ip: req.ip,
      country: utils.getRequestCountry(req),
      referrer: req.get("Referrer"),
      link
    });
  }

  // 8. Conversão pelo lado do servidor (Meta), quando configurada.
  //
  // Não é esperada: sai em segundo plano enquanto o visitante já segue para o
  // destino. Uma indisponibilidade da Meta não pode atrasar — muito menos
  // impedir — a abertura de um link.
  if (!isBot) {
    pixels.registrarClique(req, link.address);
  }

  // 9. Página de espera (monetização) ou redirecionamento direto
  if (shouldShowInterstitial(req, isBot)) {
    return renderInterstitial(req, res, link);
  }

  return res.redirect(link.target);
};

/**
 * Decide se o clique passa pela página de espera.
 *
 * Três situações nunca passam, de propósito:
 *
 * - requisição que não é HTML (API, curl, integração): quem consome a API quer
 *   o 302, não uma página com anúncio.
 * - robô, quando a opção está ligada: buscador e pré-visualização de rede
 *   social não veem anúncio, e a espera só estragaria o compartilhamento.
 * - a opção desligada: o link volta a redirecionar direto.
 */
function shouldShowInterstitial(req, isBot) {
  if (!siteSettings.get("interstitial_enabled")) return false;
  if (!req.isHTML) return false;
  if (isBot && siteSettings.get("interstitial_skip_bots")) return false;
  return true;
}

function renderInterstitial(req, res, link) {
  // 3 a 60 segundos: abaixo de 3 nenhum anúncio carrega a tempo, acima de 60 a
  // desistência é quase total
  const bruto = Number.parseInt(siteSettings.get("interstitial_seconds"), 10);
  const seconds = Math.min(60, Math.max(3, Number.isNaN(bruto) ? 7 : bruto));

  const curto = utils.getShortURL(link.address, link.domain);

  res.render("interstitial", {
    title: siteSettings.get("interstitial_title") || "Preparando seu link",
    interstitial_heading: siteSettings.get("interstitial_title") || "Preparando seu link",
    interstitial_message: siteSettings.get("interstitial_message"),
    target: link.target,
    // exibido ao visitante para ele saber para onde vai antes de clicar
    target_host: safeHost(link.target),
    short_link: curto.link,
    seconds,
    open_new_tab: !!siteSettings.get("interstitial_open_new_tab"),
    // As tags das plataformas entram aqui porque esta é a única página do
    // fluxo em que o visitante fica parado alguns segundos — tempo que o
    // script precisa para carregar e disparar. Num redirecionamento direto
    // não haveria página onde colocá-las.
    pixel_tags: siteSettings.get("pixel_on_interstitial")
      ? pixels.tags(req, link.address)
      : "",
  });
}

/**
 * Host do destino, para exibir ao visitante sem mostrar o caminho completo.
 *
 * Usa URL.parse e não `new URL(...)`: neste arquivo o identificador URL está
 * ocupado pelo módulo node:url (linha 5), então `new URL()` lançaria TypeError.
 */
function safeHost(target) {
  try {
    return URL.parse(target).hostname || "";
  } catch {
    return "";
  }
}

async function redirectProtected(req, res) {
  // 1. Get link
  const uuid = req.params.id;
  const link = await query.link.find({ uuid });

  // 2. Throw error if no link
  if (!link || !link.password) {
    throw new CustomError("Link não encontrado.", 400);
  }

  // 3. Check if password matches
  const matches = await bcrypt.compare(req.body.password, link.password);

  if (!matches) {
    throw new CustomError("Senha incorreta.", 401);
  }

  // 4. Create visit
  if (link.user_id) {
    queue.visit.add({
      userAgent: req.headers["user-agent"],
      ip: req.ip,
      country: utils.getRequestCountry(req),
      referrer: req.get("Referrer"),
      link
    });
  }

  // 5. Send target
  //
  // Link com senha vai direto ao destino, sem passar pela página de espera.
  // Mandá-lo de volta ao endereço curto criaria um laço — o visitante cairia
  // outra vez no formulário de senha. Para passar pela espera seria preciso um
  // token de uso único carregando a autorização, complexidade que não se paga
  // para o volume de links protegidos.
  if (req.isHTML) {
    res.setHeader("HX-Redirect", link.target);
    res.render("partials/protected/form", {
      id: link.uuid,
      message: "Redirecionando...",
    });
    return;
  }
  return res.status(200).send({ target: link.target });
};

async function redirectCustomDomainHomepage(req, res, next) {
  const host = utils.getRequestHost(req);
  if (host === env.DEFAULT_DOMAIN) {
    next();
    return;
  }

  const path = req.path;
  const pathName = path.replace("/", "").split("/")[0];
  if (
    path === "/" ||
    utils.preservedURLs.includes(pathName)
  ) {
    const domain = await query.domain.find({ address: host });
    if (domain?.homepage) {
      res.redirect(302, domain.homepage);
      return;
    }
  }

  next();
};

async function stats(req, res) {
  const { user } = req;
  const uuid = req.params.id;

  const link = await query.link.find({
    ...(!user.admin && { user_id: user.id }),
    uuid
  });

  if (!link) {
    if (req.isHTML) {
      res.setHeader("HX-Redirect", "/404");
      res.status(200).send("");
      return;
    }
    throw new CustomError("Link não encontrado.");
  }

  const stats = await query.visit.find({ link_id: link.id }, link.visit_count);

  if (!stats) {
    throw new CustomError("Não foi possível carregar as estatísticas do link. Tente novamente mais tarde.");
  }

  if (req.isHTML) {
    /**
     * Lista de países por período, ao lado do mapa.
     *
     * O mapa sozinho não respondia "de onde veio o clique": era preciso
     * caçar o país com o mouse, e as visitas sem país identificado não
     * apareciam em canto nenhum — num servidor sem geoip e sem proxy isso
     * significava mapa em branco e nenhuma explicação.
     */
    // os nomes de período (day/week/month/year) e a classe "hidden" são os
    // mesmos que changeStatsPeriod() já usa nos gráficos: assim a tabela
    // troca junto com o resto da tela, sem JavaScript novo
    const paises = [
      { periodo: "day",   itens: listarPaises(stats.lastDay.stats.country) },
      { periodo: "week",  oculto: true, itens: listarPaises(stats.lastWeek.stats.country) },
      { periodo: "month", oculto: true, itens: listarPaises(stats.lastMonth.stats.country) },
      { periodo: "year",  oculto: true, itens: listarPaises(stats.lastYear.stats.country) },
    ];

    res.render("partials/stats", {
      link: utils.sanitize.link_html(link),
      stats,
      paises,
      map,
    });
    return;
  }

  return res.status(200).send({
    ...stats,
    ...utils.sanitize.link(link)
  });
};

/**
 * Só os quatro cartões de métrica do painel.
 *
 * Existe para o painel acompanhar os cliques conforme eles acontecem: a tela
 * pede este pedaço a cada 15 segundos e troca os números no lugar. Sem isso o
 * resumo congelava no valor que tinha quando a página abriu, e um clique
 * recebido agora só aparecia se a pessoa recarregasse na mão.
 */
async function resumo(req, res) {
  const summary = await query.link.summary(req.user.id);

  res.render("partials/links/resumo", {
    layout: null,
    summary,
  });
}

/**
 * De onde vem os cliques da conta, somando todos os links.
 *
 * Serve a visao geral. E pedido a cada 15 segundos pela propria tela, por
 * isso devolve so o bloco e nao a pagina inteira.
 */
async function origem(req, res) {
  const contagem = await query.visit.porPais(req.user.id, 30);
  const lista = listarPaises(contagem);

  // maior valor da lista, para a barra de cada linha ser proporcional ao
  // primeiro colocado em vez de ao total (com muitos paises, todas as barras
  // ficariam curtas demais para comparar)
  const maior = lista.reduce((m, p) => Math.max(m, p.cliques), 0);

  res.render("partials/links/origem", {
    layout: null,
    paises: lista.map(function (p) {
      return { ...p, proporcao: maior > 0 ? Math.round((p.cliques / maior) * 100) : 0 };
    }),
    // todos sem pais: a tela explica o motivo em vez de so mostrar vazio
    so_indefinidos: lista.length > 0 && lista.every(p => p.desconhecido),
  });
}

module.exports = {
  origem,
  resumo,
  ban,
  create,
  edit,
  editAdmin,
  get,
  getAdmin,
  remove,
  report,
  stats,
  redirect,
  redirectProtected,
  redirectCustomDomainHomepage,
}