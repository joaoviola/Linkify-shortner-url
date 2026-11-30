/**
 * Prova que os modelos de e-mail são editáveis pelo painel e que o que sai no
 * envio é o que foi digitado.
 *
 * Antes desta mudança o painel configurava o SMTP mas não o conteúdo: as
 * frases viviam dentro de três arquivos HTML de ~500 linhas, mantidos à mão em
 * duas versões (texto e HTML) que podiam divergir — e divergiam: o e-mail de
 * confirmação de conta dizia "você solicitou a alteração do seu e-mail".
 *
 *   node test/email.test.js
 */
const BASE = process.env.BASE || "http://localhost:3000";

let passou = 0;
let falhou = 0;

function checar(desc, cond, detalhe) {
  if (cond) {
    passou++;
    console.log("  OK    " + desc);
  } else {
    falhou++;
    console.log(" FALHA  " + desc + (detalhe ? "  -> " + detalhe : ""));
  }
}

const MODELOS = [
  { nome: "verify", titulo: "confirmação de conta" },
  { nome: "reset", titulo: "redefinição de senha" },
  { nome: "change", titulo: "troca de e-mail" },
];

async function main() {
  const settings = require("../server/settings");
  const knex = require("../server/knex");
  const utils = require("../server/utils");
  await settings.load(true);

  const mail = require("../server/mail/mail");
  const admin = await knex("users").where("role", "ADMIN").first();
  const token = utils.signToken(admin);

  const CHAVES = [
    "mail_verify_subject", "mail_verify_body", "mail_verify_button",
    "mail_reset_subject", "mail_reset_body", "mail_reset_button",
    "mail_change_subject", "mail_change_body", "mail_change_button",
    "mail_footer",
  ];
  const original = {};
  for (const chave of CHAVES) {
    const row = await knex("settings").where("key", chave).first();
    original[chave] = row ? row.value : undefined;
  }

  console.log("Servidor: " + BASE + "\n");

  try {
    console.log("Os três modelos existem e montam sem marcador pendente:");

    for (const { nome, titulo } of MODELOS) {
      const msg = mail.montar(nome, "https://exemplo.com/" + nome + "/TOKEN123");

      checar(titulo + ": tem assunto", !!msg.assunto && msg.assunto.length > 3, msg.assunto);
      checar(titulo + ": o HTML não tem marcador por trocar",
        !/{{[^}]+}}/.test(msg.html),
        (msg.html.match(/{{[^}]+}}/g) || []).join(" "));
      checar(titulo + ": o link aparece na versão em texto",
        msg.texto.includes("TOKEN123"));
      checar(titulo + ": o botão aponta para o link",
        msg.html.includes('href="https://exemplo.com/' + nome + '/TOKEN123"'));
    }

    console.log("\nCada e-mail tem o texto certo (eram trocados entre si):");

    const verify = mail.montar("verify", "https://exemplo.com/x");
    const change = mail.montar("change", "https://exemplo.com/x");

    checar("confirmação de conta fala em criar conta",
      /criar sua conta|confirme seu e-mail/i.test(verify.texto), verify.texto.split("\n")[0]);
    checar("confirmação de conta NÃO fala em alterar e-mail",
      !/alterar o e-mail|alteração do seu e-mail/i.test(verify.texto));
    checar("troca de e-mail fala em alterar o e-mail",
      /alterar o e-mail/i.test(change.texto), change.texto.split("\n")[0]);

    console.log("\nEditar o modelo no painel muda o que é enviado:");

    const marca = "TEXTO-DE-TESTE-" + Date.now();
    const body = new URLSearchParams({
      grupo: "modelos",
      campos: CHAVES.join(","),
      mail_verify_subject: "Assunto " + marca,
      mail_verify_body: marca + " primeira linha.\n\nSegunda linha.",
      mail_verify_button: "Botão " + marca,
      mail_reset_subject: original.mail_reset_subject || "Redefinição de senha",
      mail_reset_body: original.mail_reset_body || "corpo",
      mail_reset_button: original.mail_reset_button || "Criar nova senha",
      mail_change_subject: original.mail_change_subject || "Confirme seu novo e-mail",
      mail_change_body: original.mail_change_body || "corpo",
      mail_change_button: original.mail_change_button || "Confirmar novo e-mail",
      mail_footer: original.mail_footer || "rodapé",
    });

    const salvar = await fetch(BASE + "/api/admin/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html",
        Cookie: "token=" + token,
      },
      body: body.toString(),
    });
    checar("o painel aceita salvar o grupo de modelos", salvar.status === 200);

    await settings.load(true);
    const editado = mail.montar("verify", "https://exemplo.com/verify/XYZ");

    checar("o assunto salvo é usado", editado.assunto.includes(marca), editado.assunto);
    checar("o corpo salvo é usado", editado.texto.includes(marca));
    checar("o texto do botão salvo é usado", editado.html.includes("Botão " + marca));
    checar("linha em branco vira dois parágrafos",
      (editado.html.match(/<p style="margin:0 0 16px;">/g) || []).length >= 2);

    console.log("\nA prévia mostra o mesmo que seria enviado:");

    const previa = await fetch(BASE + "/api/admin/settings/previa-email/verify", {
      headers: { Cookie: "token=" + token },
    });
    const html = await previa.text();

    checar("a prévia responde 200", previa.status === 200, "status " + previa.status);
    checar("a prévia traz o texto salvo", html.includes(marca));
    checar("a prévia não é indexável", previa.headers.get("x-robots-tag") === "noindex");

    const semAcesso = await fetch(BASE + "/api/admin/settings/previa-email/verify");
    checar("sem ser admin, a prévia é barrada", semAcesso.status >= 400,
      "status " + semAcesso.status);

    const inexistente = await fetch(BASE + "/api/admin/settings/previa-email/inventado", {
      headers: { Cookie: "token=" + token },
    });
    checar("modelo inexistente responde 404", inexistente.status === 404,
      "status " + inexistente.status);

    console.log("\nO texto do admin é escapado antes de entrar no HTML:");

    const perigoso = mail.montar("verify", 'https://exemplo.com/"><script>alert(1)</script>');
    checar("o link é escapado no atributo href", !perigoso.html.includes("<script>alert(1)"));

  } finally {
    for (const [chave, valor] of Object.entries(original)) {
      if (valor === undefined) await knex("settings").where("key", chave).del();
      else await knex("settings").where("key", chave).update({ value: valor });
    }
    // o servidor guarda as configurações em cache por 15s; um save pela rota
    // real força o recarregamento e evita contaminar a suíte seguinte
    await fetch(BASE + "/api/admin/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html",
        Cookie: "token=" + token,
      },
      body: new URLSearchParams({
        grupo: "identidade",
        campos: "site_name,site_tagline,site_description,site_theme_color",
        site_name: settings.get("site_name"),
        site_tagline: settings.get("site_tagline"),
        site_description: settings.get("site_description"),
        site_theme_color: settings.get("site_theme_color"),
      }).toString(),
    }).catch(() => {});

    console.log("\nEstado anterior restaurado.");
    await knex.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
