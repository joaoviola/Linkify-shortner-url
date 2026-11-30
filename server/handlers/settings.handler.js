const { CustomError } = require("../utils");
const query = require("../queries");
const settings = require("../settings");
const mail = require("../mail");

// aceita "exemplo.com", "links.exemplo.com", "localhost:3000"
const DOMAIN = /^(localhost(:\d{2,5})?|([a-z0-9](-?[a-z0-9])*\.)+[a-z]{2,}(:\d{2,5})?)$/i;

/** Tira protocolo, barra final e espaços de um domínio digitado no painel. */
function cleanDomain(value) {
  return String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
}

/**
 * O domínio dos links precisa ser um domínio que este servidor atende.
 *
 * A primeira versão desta checagem usava lista de bloqueio, com os encurtadores
 * conhecidos. Isso não funciona: é impossível enumerar todo domínio que não
 * pertence a alguém. Bastou digitar "lin.pro" para passar, e o resultado foi
 * todo link do site sendo exibido como "https://lin.pro/abc123" — endereço que
 * não responde. O sintoma ("meu link dá not found") não aponta para a causa.
 *
 * A checagem certa é positiva: só vale o domínio principal ou um domínio já
 * cadastrado na tabela `domains`, que é por onde um domínio próprio entra no
 * sistema. Qualquer outro é recusado com a explicação.
 */
async function dominiosPermitidos() {
  const principal = settings.get("main_domain");
  const cadastrados = await query.domain.get({});

  return {
    principal,
    lista: [principal, ...cadastrados.map(d => d.address)].filter(Boolean),
  };
}

/**
 * Salva um grupo de configurações.
 *
 * Recebe o formulário inteiro de um grupo. Checkboxes que o navegador não envia
 * quando desmarcados são reconstruídos a partir do campo oculto "campos", que
 * lista as chaves presentes no formulário — sem isso, desmarcar uma opção não
 * teria efeito, porque a chave simplesmente não chegaria.
 */
async function save(req, res) {
  const group = req.body.grupo;
  if (!settings.GROUPS.some(g => g.id === group)) {
    throw new CustomError("Grupo de configurações inválido.", 400);
  }

  const keys = String(req.body.campos || "")
    .split(",")
    .map(k => k.trim())
    .filter(key => settings.FIELDS[key] && settings.FIELDS[key].group === group);

  if (!keys.length) {
    throw new CustomError("Nenhum campo para salvar.", 400);
  }

  const values = {};
  const errors = {};

  for (const key of keys) {
    const field = settings.FIELDS[key];

    if (field.type === "boolean") {
      // checkbox ausente no corpo significa desmarcado
      values[key] = req.body[key] !== undefined;
      continue;
    }

    let value = req.body[key] ?? "";

    if (key === "main_domain" || key === "link_domain") {
      value = cleanDomain(value);
      // link_domain pode ficar vazio: nesse caso cai no domínio principal
      const required = key === "main_domain";

      if (value && !DOMAIN.test(value)) {
        errors[key] = "Domínio inválido. Use o formato links.seudominio.com, sem https:// e sem barra no final.";
      } else if (!value && required) {
        errors[key] = "Informe o domínio principal do site.";
      } else if (key === "link_domain" && value) {
        // Validação POSITIVA: só passa o domínio principal ou um domínio já
        // cadastrado no sistema. Qualquer outro endereço aqui gera links que
        // são exibidos mas não respondem, e o sintoma não aponta para a causa.
        const { principal, lista } = await dominiosPermitidos();

        if (!lista.includes(value)) {
          errors[key] =
            '"' + value + '" não é um domínio deste servidor, então os links ' +
            "gerados com ele seriam exibidos mas não abririam. " +
            "Use \"" + principal + "\", deixe em branco (que é o mesmo efeito), " +
            "ou cadastre o domínio primeiro em Configurações > Meus domínios e " +
            "aponte o DNS dele para cá.";
        }
      }
    }

    if (key === "site_theme_color" && value && !/^#[0-9a-fA-F]{3,8}$/.test(value.trim())) {
      errors[key] = "Use uma cor em hexadecimal, como #2563eb.";
    }

    values[key] = typeof value === "string" ? value.trim() : value;
  }

  if (Object.keys(errors).length) {
    // devolve o formulário com os erros, sem perder o que a pessoa digitou
    const fields = settings.fieldsOf(group).map(field => ({
      ...field,
      value: values[field.key] !== undefined ? values[field.key] : field.value,
      error: errors[field.key],
    }));

    if (req.isHTML) {
      // 200 de propósito: o htmx não troca o conteúdo em respostas 4xx, então
      // um 400 aqui faria a tela simplesmente não reagir e o usuário nunca
      // veria o motivo da recusa. É a mesma convenção do resto do projeto
      // (ver helpers.error, que renderiza o template de erro com 200).
      res.render("partials/admin/settings/form", {
        layout: null,
        group,
        fields,
        groups: settings.GROUPS.map(g => ({ ...g, is_active: g.id === group })),
        saved: false,
      });
      return;
    }

    res.status(400).send({ errors });
    return;
  }

  await settings.save(values);

  // mudou o domínio dos links: reconfere na hora, sem esperar o próximo ciclo,
  // para o diagnóstico já mostrar o resultado quando a tela recarregar
  if ("link_domain" in values || "main_domain" in values) {
    require("../dominio").verificar().catch(() => {});
  }

  if (req.isHTML) {
    res.render("partials/admin/settings/form", {
      layout: null,
      group,
      fields: settings.fieldsOf(group),
      groups: settings.GROUPS.map(g => ({ ...g, is_active: g.id === group })),
      saved: true,
    });
    return;
  }

  res.status(200).send({ message: "Configurações salvas.", group });
}

/**
 * Dispara um envio de teste com o SMTP já salvo.
 *
 * Existe para a pessoa descobrir no painel que o SMTP está errado, em vez de
 * descobrir quando o primeiro visitante tentar se cadastrar e receber um erro
 * genérico. Responde sempre 200 com a mensagem dentro do HTML, porque o htmx
 * não troca conteúdo em respostas 4xx.
 */
async function testEmail(req, res) {
  const destino = String(req.body.destino || "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destino)) {
    res.render("partials/admin/settings/test_result", {
      layout: null,
      erro: "Informe um endereço de e-mail válido.",
    });
    return;
  }

  try {
    await mail.sendTestEmail(destino);
    res.render("partials/admin/settings/test_result", {
      layout: null,
      sucesso: "Mensagem enviada para " + destino + ". Confira a caixa de entrada e o spam.",
    });
  } catch (error) {
    // a mensagem do nodemailer é o que realmente ajuda aqui (porta errada,
    // autenticação recusada, certificado inválido), então ela vai para a tela
    res.render("partials/admin/settings/test_result", {
      layout: null,
      erro: error.message || "Não foi possível enviar.",
    });
  }
}

/**
 * Prévia de um modelo de e-mail.
 *
 * Existe porque o modelo é editado como texto e enviado como HTML: sem ver o
 * resultado montado, a única forma de conferir uma alteração seria disparar um
 * e-mail de verdade a cada ajuste. A prévia usa o mesmo montador do envio, não
 * uma cópia — se divergissem, ela deixaria de provar qualquer coisa.
 */
async function previewEmail(req, res) {
  const nomes = { verify: "confirmação de conta", reset: "redefinição de senha", change: "troca de e-mail" };
  const nome = req.params.nome;

  if (!nomes[nome]) {
    res.status(404).send("Modelo desconhecido.");
    return;
  }

  const mail = require("../mail/mail");
  const exemplo = mail.enderecoDe("/" + nome + "/ABC123EXEMPLO");
  const msg = mail.montar(nome, exemplo);

  res.set("Content-Type", "text/html; charset=utf-8");
  // a prévia não é página do site: nunca deve ser indexada nem guardada
  res.set("X-Robots-Tag", "noindex");
  res.set("Cache-Control", "no-store");
  res.send(msg.html);
}

module.exports = {
  previewEmail,
  save,
  testEmail,
};
