const { CustomError } = require("../utils");
const query = require("../queries");

/**
 * Gerenciamento das redes de anúncio.
 *
 * O desenho aqui é deliberado: os campos de script NÃO ficam abertos na tela.
 * A lista mostra apenas nome, posição e situação; o código só aparece ao clicar
 * em Editar. Um campo de texto grande e sempre visível é fácil de apagar sem
 * perceber — e perder o código da rede significa parar de monetizar sem saber.
 *
 * Desligar é separado de excluir, pelo mesmo motivo: desligar preserva o código.
 */

function limpar(valor) {
  return String(valor ?? "").trim();
}

/** Lê e valida o formulário. Devolve { dados, erros }. */
function lerFormulario(body) {
  const erros = {};

  const name = limpar(body.name);
  if (!name) erros.name = "Dê um nome para identificar esta rede.";
  if (name.length > 80) erros.name = "O nome deve ter no máximo 80 caracteres.";

  const provider = query.adNetwork.PROVIDERS[body.provider] ? body.provider : "custom";

  // várias posições: o formulário envia checkboxes, que chegam como string
  // única quando só uma está marcada e como array quando há mais de uma
  const marcadas = []
    .concat(body.position || [])
    .flatMap(p => String(p).split(","))
    .map(p => p.trim())
    .filter(p => query.adNetwork.POSITIONS[p]);

  const positions = [...new Set(marcadas)];
  if (!positions.length) {
    erros.position = "Marque ao menos uma posição onde esta rede deve aparecer.";
  }

  const script_head = limpar(body.script_head);
  const script_body = limpar(body.script_body);

  // uma rede sem código nenhum não anuncia nada; é erro de preenchimento
  if (!script_head && !script_body) {
    erros.script_body = "Cole ao menos um código: o de inicialização ou o da unidade de anúncio.";
  }

  const sort_order = Number.parseInt(body.sort_order, 10);

  return {
    erros,
    dados: {
      name,
      provider,
      // guardado como lista separada por vírgula na mesma coluna de texto
      position: positions.join(","),
      script_head,
      script_body,
      enabled: body.enabled !== undefined,
      sort_order: Number.isNaN(sort_order) ? 0 : sort_order,
    },
  };
}

/** Dados comuns a todas as telas da aba. */
async function contexto(extra) {
  const networks = await query.adNetwork.getAll();

  return {
    layout: null,
    networks,
    tem_rede: networks.length > 0,
    providers: Object.entries(query.adNetwork.PROVIDERS).map(([id, p]) => ({
      id,
      ...p,
    })),
    positions: Object.entries(query.adNetwork.POSITIONS).map(([id, label]) => ({
      id,
      label,
      // "intersticial" no inicio do id marca as posicoes da pagina de espera
      is_espera: id.startsWith("intersticial"),
    })),
    ...extra,
  };
}

/** Lista das redes — o conteúdo da aba Anúncios. */
async function list(req, res) {
  res.render("partials/admin/ads/list", await contexto());
}

/** Formulário vazio, para adicionar. */
async function newForm(req, res) {
  const provider = query.adNetwork.PROVIDERS[req.query.provider] ? req.query.provider : "custom";

  res.render("partials/admin/ads/form", await contexto({
    form: {
      provider,
      // ja vem com as duas posicoes da pagina de espera marcadas: e onde o
      // tempo de exibicao e maior e a receita tambem
      positions: ["intersticial_topo", "intersticial_meio"],
      enabled: true,
      sort_order: 0,
    },
    provider_info: query.adNetwork.PROVIDERS[provider],
    is_new: true,
  }));
}

/** Formulário preenchido, para editar. */
async function editForm(req, res) {
  const network = await query.adNetwork.find(req.params.id);
  if (!network) throw new CustomError("Rede de anúncio não encontrada.", 404);

  res.render("partials/admin/ads/form", await contexto({
    form: network,
    provider_info: query.adNetwork.PROVIDERS[network.provider],
    is_new: false,
  }));
}

async function create(req, res) {
  const { dados, erros } = lerFormulario(req.body);

  if (Object.keys(erros).length) {
    // 200 de propósito: o htmx não troca conteúdo em respostas 4xx, então um
    // 400 faria a tela não reagir e o erro nunca aparecer
    res.render("partials/admin/ads/form", await contexto({
      form: { ...dados, id: null },
      provider_info: query.adNetwork.PROVIDERS[dados.provider],
      is_new: true,
      erros,
    }));
    return;
  }

  await query.adNetwork.add(dados);
  res.render("partials/admin/ads/list", await contexto({
    aviso_ok: "Rede \"" + dados.name + "\" adicionada.",
  }));
}

async function edit(req, res) {
  const network = await query.adNetwork.find(req.params.id);
  if (!network) throw new CustomError("Rede de anúncio não encontrada.", 404);

  const { dados, erros } = lerFormulario(req.body);

  if (Object.keys(erros).length) {
    res.render("partials/admin/ads/form", await contexto({
      form: { ...dados, id: network.id },
      provider_info: query.adNetwork.PROVIDERS[dados.provider],
      is_new: false,
      erros,
    }));
    return;
  }

  await query.adNetwork.update(network.id, dados);
  res.render("partials/admin/ads/list", await contexto({
    aviso_ok: "Rede \"" + dados.name + "\" atualizada.",
  }));
}

/** Liga/desliga preservando o código salvo. */
async function toggle(req, res) {
  const network = await query.adNetwork.toggle(req.params.id);
  if (!network) throw new CustomError("Rede de anúncio não encontrada.", 404);

  res.render("partials/admin/ads/list", await contexto({
    aviso_ok: "Rede \"" + network.name + "\" " + (network.enabled ? "ativada" : "desativada") + ".",
  }));
}

/** Pede confirmação antes de excluir — exclusão apaga o código de vez. */
async function confirmRemove(req, res) {
  const network = await query.adNetwork.find(req.params.id);
  if (!network) throw new CustomError("Rede de anúncio não encontrada.", 404);

  res.render("partials/admin/ads/confirm_remove", {
    layout: null,
    network,
  });
}

async function remove(req, res) {
  const network = await query.adNetwork.find(req.params.id);
  if (!network) throw new CustomError("Rede de anúncio não encontrada.", 404);

  await query.adNetwork.remove(network.id);
  res.render("partials/admin/ads/list", await contexto({
    aviso_ok: "Rede \"" + network.name + "\" excluída.",
  }));
}

module.exports = {
  confirmRemove,
  create,
  edit,
  editForm,
  list,
  newForm,
  remove,
  toggle,
};
