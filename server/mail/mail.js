const nodemailer = require("nodemailer");
const path = require("node:path");
const fs = require("node:fs");

const { CustomError, semTLS } = require("../utils");
const settings = require("../settings");
const env = require("../env");

/**
 * Envio de e-mail configurado pelo painel do admin.
 *
 * Antes tudo vinha de variável de ambiente e o transporte era criado uma única
 * vez, no carregamento do módulo. Resultado: para ligar o SMTP era preciso
 * acesso ao servidor e reiniciar o app — e enquanto isso o cadastro público
 * respondia 400, porque o portão de acesso lia MAIL_ENABLED congelado.
 *
 * Agora a configuração vem de settings (com as variáveis de ambiente ainda
 * valendo como padrão) e o transporte é recriado quando algum dado do SMTP
 * muda. A comparação por assinatura evita abrir uma conexão nova a cada envio.
 */

function mailConfig() {
  const host = settings.get("mail_host");
  const user = settings.get("mail_user");

  return {
    host,
    port: Number(settings.get("mail_port") || 587),
    secure: !!settings.get("mail_secure"),
    auth: user
      ? { user, pass: settings.get("mail_password") }
      : undefined,
  };
}

let transporter;
let assinaturaAtual;

function getTransporter() {
  const config = mailConfig();
  const assinatura = JSON.stringify(config);

  if (!transporter || assinatura !== assinaturaAtual) {
    transporter = nodemailer.createTransport(config);
    assinaturaAtual = assinatura;
  }

  return transporter;
}

function isEnabled() {
  return !!settings.get("mail_enabled");
}

function remetente() {
  return settings.get("mail_from") || settings.get("mail_user");
}

/**
 * Montagem das mensagens.
 *
 * O texto de cada e-mail agora vem do painel (grupo "Modelos de e-mail") e a
 * moldura vem de template-base.html. Antes eram três arquivos HTML de ~500
 * linhas com as frases cravadas no meio das tabelas: para trocar uma palavra
 * era preciso editar HTML no servidor, e o painel configurava o SMTP mas não o
 * que seria enviado por ele.
 */
let molde = null;

function moldeBase() {
  if (!molde) {
    molde = fs.readFileSync(
      path.join(__dirname, "template-base.html"),
      { encoding: "utf-8" }
    );
  }
  return molde;
}

/** Troca os marcadores comuns a todas as mensagens. */
function marcadores(corpo, extras) {
  const valores = {
    domain: settings.get("main_domain") || env.DEFAULT_DOMAIN,
    site_name: settings.get("site_name") || env.SITE_NAME,
    ...extras,
  };

  return Object.entries(valores).reduce(
    (texto, [chave, valor]) =>
      texto.replace(new RegExp("{{" + chave + "}}", "gim"), valor ?? ""),
    corpo
  );
}

/**
 * Escapa o que o admin digitou antes de inserir no HTML.
 *
 * O texto vem de um campo do painel e é interpolado dentro de uma página: sem
 * escapar, um "&" ou um "<" no texto quebraria a marcação, e alguém com acesso
 * de admin poderia injetar script na mensagem enviada a terceiros.
 */
function escaparHTML(texto) {
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Linha em branco vira parágrafo; quebra simples vira <br>. */
function paragrafos(texto) {
  return String(texto)
    .split(/\n\s*\n/)
    .map(bloco => bloco.trim())
    .filter(Boolean)
    .map(bloco =>
      '<p style="margin:0 0 16px;">' +
      escaparHTML(bloco).replace(/\n/g, "<br>") +
      "</p>"
    )
    .join("\n");
}

/**
 * Monta assunto, versão em texto e versão em HTML de uma mensagem.
 *
 * As duas versões saem do MESMO texto: é o que garante que editar o modelo no
 * painel muda as duas, sem a versão em texto ficar para trás — foi assim que o
 * e-mail de confirmação acabou dizendo "você solicitou a alteração do seu
 * e-mail" no projeto original, porque os dois textos eram mantidos à mão e
 * estavam trocados entre si.
 */
function montar(nome, link) {
  const assunto = marcadores(settings.get("mail_" + nome + "_subject"), { link });
  const corpo = marcadores(settings.get("mail_" + nome + "_body"), { link });
  const botao = marcadores(settings.get("mail_" + nome + "_button"), { link });
  const rodape = marcadores(settings.get("mail_footer"), { link });

  const texto =
    corpo + "\n\n" + link + "\n\n" + "-".repeat(32) + "\n" + rodape;

  let html = moldeBase()
    .replace(/{{assunto}}/gm, escaparHTML(assunto))
    // o resumo que a caixa de entrada exibe ao lado do assunto
    .replace(/{{previa}}/gm, escaparHTML(corpo.split(/\n/)[0] || assunto))
    .replace(/{{cor}}/gm, settings.get("site_theme_color") || "#2563eb")
    .replace(/{{site_name}}/gm, escaparHTML(settings.get("site_name") || env.SITE_NAME))
    .replace(/{{domain}}/gm, escaparHTML(settings.get("main_domain") || env.DEFAULT_DOMAIN))
    .replace(/{{corpo}}/gm, paragrafos(corpo))
    .replace(/{{rodape}}/gm, paragrafos(rodape));

  // o trecho entre {{#botao}} e {{/botao}} só entra quando há link de ação
  html = link
    ? html.replace(/{{#botao}}|{{\/botao}}/gm, "")
    : html.replace(/{{#botao}}[\s\S]*?{{\/botao}}/gm, "");

  html = html
    .replace(/{{botao_url}}/gm, escaparHTML(link || ""))
    .replace(/{{botao_texto}}/gm, escaparHTML(botao));

  return { assunto, texto, html };
}

/** Endereço público de uma ação, já com o domínio configurado. */
function enderecoDe(caminho) {
  const domain = settings.get("main_domain") || env.DEFAULT_DOMAIN;
  // mesma regra dos links curtos: endereco sem TLS possivel (localhost, IP)
  // sai http, senao o botao do e-mail aponta para uma porta que nao atende
  const protocolo = settings.get("force_https") && !semTLS(domain) ? "https" : "http";
  return protocolo + "://" + domain + caminho;
}

function exigirEnvioLigado(acao) {
  if (!isEnabled()) {
    throw new CustomError(
      "O envio de e-mail está desligado. Ligue e configure o SMTP em " +
      "Configurações do site > E-mail para " + acao + ".",
      400
    );
  }
  if (!settings.get("mail_host")) {
    throw new CustomError(
      "O servidor SMTP não está configurado. Preencha os dados em " +
      "Configurações do site > E-mail.",
      400
    );
  }
}

/**
 * Mensagens para as falhas de SMTP que realmente acontecem na prática.
 * Sem isso o erro do nodemailer sobe como erro inesperado e o site mostra um
 * "Ocorreu um erro" genérico, que não diz a ninguém o que corrigir.
 */
function explicar(error) {
  const host = settings.get("mail_host");
  const porta = settings.get("mail_port");

  const codigo = error && error.code;
  const mensagem = (error && error.message) || "";

  // O nodemailer agrupa várias falhas de rede sob ESOCKET e guarda a causa real
  // na mensagem ("connect ECONNREFUSED 127.0.0.1:9999"). Olhar só o code daria
  // o diagnóstico errado — diria "falha de TLS" para uma porta fechada.
  const causa = codigo === "ESOCKET"
    ? (mensagem.match(/\b(ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET)\b/) || [])[1] || codigo
    : codigo;

  if (causa === "ECONNREFUSED") {
    return `O servidor recusou a conexão em ${host}:${porta}. Nada está escutando nessa porta — confira o endereço e a porta.`;
  }
  if (causa === "ETIMEDOUT" || causa === "ESOCKETTIMEDOUT") {
    return `Tempo esgotado ao conectar em ${host}:${porta}. A porta pode estar bloqueada pelo provedor de hospedagem.`;
  }
  if (causa === "ENOTFOUND" || causa === "EDNS") {
    return `O endereço "${host}" não foi encontrado no DNS. Confira o nome do servidor SMTP.`;
  }
  if (causa === "EHOSTUNREACH" || causa === "ECONNRESET") {
    return `A conexão com ${host}:${porta} foi interrompida. Verifique firewall e porta.`;
  }
  if (causa === "EAUTH") {
    return "O servidor recusou o usuário ou a senha. No Gmail é preciso gerar uma senha de app — a senha da conta não funciona.";
  }
  if (causa === "ESOCKET") {
    return `Falha de TLS em ${host}:${porta}. Verifique a opção "Conexão SSL direta": ela deve estar marcada só na porta 465.`;
  }
  if (causa === "EENVELOPE") {
    return "O servidor recusou o remetente ou o destinatário. Confira o campo de remetente exibido.";
  }

  return mensagem ? "Falha no envio: " + mensagem : null;
}

async function enviar(opcoes, erroAoFalhar) {
  let mail;

  try {
    mail = await getTransporter().sendMail({
      from: remetente(),
      ...opcoes,
    });
  } catch (error) {
    throw new CustomError(explicar(error) || erroAoFalhar, 500);
  }

  if (!mail.accepted.length) {
    throw new CustomError(erroAoFalhar);
  }

  return mail;
}

async function verification(user) {
  exigirEnvioLigado("confirmar o cadastro");

  const msg = montar("verify", enderecoDe("/verify/" + user.verification_token));

  await enviar(
    { to: user.email, subject: msg.assunto, text: msg.texto, html: msg.html },
    "Não foi possível enviar o e-mail de confirmação. Tente novamente mais tarde."
  );
}

async function changeEmail(user) {
  exigirEnvioLigado("alterar o e-mail");

  const msg = montar("change", enderecoDe("/verify-email/" + user.change_email_token));

  await enviar(
    { to: user.change_email_address, subject: msg.assunto, text: msg.texto, html: msg.html },
    "Não foi possível enviar o e-mail de confirmação. Tente novamente mais tarde."
  );
}

async function resetPasswordToken(user) {
  exigirEnvioLigado("redefinir a senha");

  const msg = montar("reset", enderecoDe("/reset-password/" + user.reset_password_token));

  await enviar(
    { to: user.email, subject: msg.assunto, text: msg.texto, html: msg.html },
    "Não foi possível enviar o e-mail de redefinição. Tente novamente mais tarde."
  );
}

async function sendReportEmail(link) {
  exigirEnvioLigado("receber denúncias");

  const destino = settings.get("report_email") || env.REPORT_EMAIL;
  if (!destino) {
    throw new CustomError("Nenhum e-mail de denúncias está configurado.", 400);
  }

  await enviar(
    { to: destino, subject: "[DENÚNCIA]", text: link, html: link },
    "Não foi possível enviar a denúncia. Tente novamente mais tarde."
  );
}

/**
 * Envio de teste, disparado pelo painel. Serve para a pessoa descobrir que o
 * SMTP está errado ali mesmo, e não quando o primeiro usuário tentar se
 * cadastrar e receber um erro genérico.
 */
async function sendTestEmail(destino) {
  exigirEnvioLigado("testar o envio");

  const site_name = settings.get("site_name") || env.SITE_NAME;

  await enviar(
    {
      to: destino,
      subject: "[" + site_name + "] Teste de envio",
      text:
        "Se você está lendo esta mensagem, o SMTP do " + site_name +
        " está configurado corretamente.",
      html:
        "<p>Se você está lendo esta mensagem, o SMTP do <b>" + site_name +
        "</b> está configurado corretamente.</p>",
    },
    "O servidor SMTP aceitou a conexão mas recusou a mensagem."
  );
}

module.exports = {
  montar,
  enderecoDe,
  changeEmail,
  isEnabled,
  resetPasswordToken,
  sendReportEmail,
  sendTestEmail,
  verification,
};
