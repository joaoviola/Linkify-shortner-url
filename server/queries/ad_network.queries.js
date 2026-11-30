const knex = require("../knex");

/**
 * Provedores reconhecidos.
 *
 * O logo é um selo desenhado em SVG com a cor da marca, não a arte oficial —
 * não dá para embutir o logo registrado de cada empresa no projeto. Quem quiser
 * a arte real coloca o arquivo em custom/images e informa o caminho no campo de
 * logo personalizado.
 *
 * `head_hint` é o texto de ajuda do campo de script de inicialização, que muda
 * bastante de rede para rede.
 */
const PROVIDERS = {
  adsense: {
    label: "Google AdSense",
    sigla: "A",
    cor: "#1a73e8",
    head_hint: 'O script que começa com <script async src="https://pagead2.googlesyndication.com/...">. Cole uma vez só, aqui.',
    body_hint: 'O bloco <ins class="adsbygoogle"> da unidade, junto com o <script> que chama adsbygoogle.push({}).',
    aviso: "O AdSense proíbe pop-under e cliques forçados. Usar o AdSense na página intermediária com abertura automática põe sua conta em risco — leia o aviso na seção de monetização.",
  },
  adsterra: {
    label: "Adsterra",
    sigla: "AT",
    cor: "#ff4e00",
    head_hint: "Normalmente a Adsterra entrega tudo num único bloco; nesse caso deixe este campo vazio e cole no campo de baixo.",
    body_hint: "O código da unidade (banner, social bar, popunder ou native).",
    aviso: "",
  },
  monetag: {
    label: "Monetag",
    sigla: "M",
    cor: "#6c5ce7",
    head_hint: "Se a Monetag fornecer uma tag de verificação ou um loader, cole aqui.",
    body_hint: "O código da zona de anúncio.",
    aviso: "",
  },
  propellerads: {
    label: "PropellerAds",
    sigla: "P",
    cor: "#00b5e2",
    head_hint: "Loader ou tag de verificação, se houver.",
    body_hint: "O código da zona de anúncio.",
    aviso: "",
  },
  custom: {
    label: "Outra rede (personalizada)",
    sigla: "•",
    cor: "#64748b",
    head_hint: "Script que a rede pede para colocar no <head>, se houver.",
    body_hint: "Código da unidade de anúncio.",
    aviso: "",
  },
};

/**
 * Posições onde uma rede pode ser exibida.
 * As duas primeiras são do site; as duas últimas, da página intermediária —
 * onde fica o maior tempo de exibição e, por consequência, a maior receita.
 */
const POSITIONS = {
  intersticial_topo: "Página de espera — topo",
  intersticial_meio: "Página de espera — ao lado da contagem",
  topo: "Site — banner do topo",
  pos_encurtador: "Site — abaixo do encurtador",
  lateral: "Site — barra lateral",
  rodape: "Site — rodapé",
};

/**
 * Posições de uma rede, como lista.
 *
 * A coluna `position` guarda uma ou mais posições separadas por vírgula. Era um
 * valor único, e isso criava uma armadilha: quem escolhia "abaixo do encurtador"
 * (posição do site) não via o anúncio na página de espera, que tem posições
 * próprias — e o sintoma era "a rede de anúncio não funciona". Permitir várias
 * posições resolve sem precisar cadastrar a mesma rede duas vezes.
 */
function parsePositions(value) {
  return String(value || "")
    .split(",")
    .map(p => p.trim())
    .filter(p => POSITIONS[p]);
}

function normalize(row) {
  const provider = PROVIDERS[row.provider] ? row.provider : "custom";
  const positions = parsePositions(row.position);

  return {
    ...row,
    enabled: !!row.enabled,
    provider,
    provider_label: PROVIDERS[provider].label,
    provider_sigla: PROVIDERS[provider].sigla,
    provider_cor: PROVIDERS[provider].cor,
    positions,
    position_label: positions.length
      ? positions.map(p => POSITIONS[p]).join(" + ")
      : "nenhuma posição",
    tem_head: !!(row.script_head && row.script_head.trim()),
    tem_body: !!(row.script_body && row.script_body.trim()),
  };
}

async function getAll() {
  const rows = await knex("ad_networks")
    .select("*")
    .orderBy("sort_order", "asc")
    .orderBy("id", "asc");
  return rows.map(normalize);
}

/** Só as ligadas, agrupadas por posição — é o que as views consomem. */
async function getActiveByPosition() {
  const rows = await knex("ad_networks")
    .where("enabled", true)
    .select("*")
    .orderBy("sort_order", "asc")
    .orderBy("id", "asc");

  const porPosicao = {};
  const head = [];

  for (const row of rows) {
    if (row.script_head && row.script_head.trim()) head.push(row.script_head);
    if (!row.script_body || !row.script_body.trim()) continue;

    // a mesma unidade entra em cada posição marcada
    for (const posicao of parsePositions(row.position)) {
      porPosicao[posicao] = porPosicao[posicao] || [];
      porPosicao[posicao].push(row.script_body);
    }
  }

  return { head, porPosicao };
}

async function find(id) {
  const row = await knex("ad_networks").where("id", id).first();
  return row ? normalize(row) : null;
}

async function add(data) {
  const [created] = await knex("ad_networks").insert(data, "*");
  // mysql e sqlite não suportam returning e devolvem o id
  const id = typeof created === "number" ? created : created.id;
  return find(id);
}

async function update(id, data) {
  await knex("ad_networks")
    .where("id", id)
    .update({ ...data, updated_at: knex.fn.now() });
  return find(id);
}

async function remove(id) {
  return knex("ad_networks").where("id", id).del();
}

/** Liga/desliga sem tocar no código salvo. */
async function toggle(id) {
  const atual = await find(id);
  if (!atual) return null;
  return update(id, { enabled: !atual.enabled });
}

module.exports = {
  POSITIONS,
  PROVIDERS,
  add,
  find,
  getActiveByPosition,
  getAll,
  remove,
  toggle,
  update,
};
