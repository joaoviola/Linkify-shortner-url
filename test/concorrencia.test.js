/**
 * Prova que requisições simultâneas de pessoas diferentes não se misturam.
 *
 * Por que isto existe, e por que é o teste mais importante antes de entrar no
 * ar: o `hbs` tem um alerta de segurança em aberto, sem correção publicada,
 * sobre exposição de informação. O motor de templates guarda estado em módulo,
 * e um estado compartilhado entre requisições é exatamente o caminho por onde
 * os dados de uma conta aparecem na tela de outra.
 *
 * test/isolamento.test.js já prova que o usuário B não ALCANÇA os dados de A
 * pedindo por eles. Esse é um ataque deliberado. Aqui o risco é outro e mais
 * sorrateiro: os dois pedem só as próprias páginas, ao mesmo tempo, e a
 * resposta de um chega contaminada com o conteúdo do outro — sem ninguém
 * tentar nada.
 *
 * Num encurtador que hospeda links de várias pessoas, esse vazamento seria
 * invisível até alguém reclamar.
 *
 *   node test/concorrencia.test.js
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

const RODADAS = 25;

async function main() {
  const knex = require("../server/knex");
  const utils = require("../server/utils");
  const bcrypt = require("bcryptjs");
  const settings = require("../server/settings");
  await settings.load(true);

  const marca = Date.now();
  const contas = [];

  try {
    // duas contas com conteúdo bem diferente, para o vazamento ser visível
    for (const nome of ["ALFA", "BETA"]) {
      const email = "conc-" + nome.toLowerCase() + "-" + marca + "@exemplo.com";
      const senha = await bcrypt.hash("senhaforte123", 10);

      await knex("users").insert({
        email,
        password: senha,
        name: "Conta " + nome,
        verified: true,
        verification_token: "x-" + nome + "-" + marca,
        verification_expires: utils.dateToUTC(new Date(Date.now() + 3600000)),
      });

      const user = await knex("users").where("email", email).first();
      const token = utils.signToken(user);

      // um link com descrição única: é o que procuramos na resposta do outro
      const r = await fetch(BASE + "/api/v2/links", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "token=" + token },
        body: JSON.stringify({
          target: "https://example.com/" + nome.toLowerCase(),
          description: "SEGREDO-DE-" + nome + "-" + marca,
        }),
      });
      const link = await r.json();

      contas.push({ nome, email, token, user, marca: "SEGREDO-DE-" + nome + "-" + marca, link });
      checar("conta " + nome + " criada com link próprio", !!link.address,
        JSON.stringify(link).slice(0, 100));
    }

    const [alfa, beta] = contas;

    console.log("\n" + (RODADAS * 2) + " requisições simultâneas, alternando as duas contas:");

    // dispara tudo de uma vez: é a condição em que estado compartilhado
    // entre requisições se manifesta
    const pedidos = [];
    for (let i = 0; i < RODADAS; i++) {
      for (const conta of [alfa, beta]) {
        pedidos.push(
          fetch(BASE + "/links", {
            headers: { Accept: "text/html", Cookie: "token=" + conta.token },
          })
            .then(r => r.text())
            .then(html => ({ conta, html }))
        );
      }
    }

    const respostas = await Promise.all(pedidos);

    let vazamentos = 0;
    let semProprio = 0;

    for (const { conta, html } of respostas) {
      const outra = conta === alfa ? beta : alfa;

      if (html.includes(outra.marca)) vazamentos++;
      if (html.includes(outra.email)) vazamentos++;
    }

    checar("nenhuma resposta trouxe dado da outra conta", vazamentos === 0,
      vazamentos + " vazamento(s) em " + respostas.length + " respostas");

    console.log("\nAs mesmas páginas, agora a tabela de links por htmx:");

    const tabelas = [];
    for (let i = 0; i < RODADAS; i++) {
      for (const conta of [alfa, beta]) {
        tabelas.push(
          fetch(BASE + "/api/links", {
            headers: { Accept: "text/html", "HX-Request": "true", Cookie: "token=" + conta.token },
          })
            .then(r => r.text())
            .then(html => ({ conta, html }))
        );
      }
    }

    const resTabelas = await Promise.all(tabelas);
    let vazTabela = 0;
    let certos = 0;

    for (const { conta, html } of resTabelas) {
      const outra = conta === alfa ? beta : alfa;
      if (html.includes(outra.marca)) vazTabela++;
      if (html.includes(conta.marca)) certos++;
    }

    checar("nenhuma tabela trouxe o link da outra conta", vazTabela === 0,
      vazTabela + " vazamento(s)");
    checar("cada tabela trouxe o próprio link", certos === resTabelas.length,
      certos + " de " + resTabelas.length);

    console.log("\nPáginas públicas e privadas misturadas:");

    // o risco aqui é a página pública sair com o menu lateral de alguém
    // logado, ou vice-versa
    const misto = [];
    for (let i = 0; i < RODADAS; i++) {
      misto.push(
        fetch(BASE + "/", { headers: { Accept: "text/html" } })
          .then(r => r.text()).then(html => ({ tipo: "publica", html }))
      );
      misto.push(
        fetch(BASE + "/", { headers: { Accept: "text/html", Cookie: "token=" + alfa.token } })
          .then(r => r.text()).then(html => ({ tipo: "privada", html }))
      );
    }

    const resMisto = await Promise.all(misto);
    const publicasComSessao = resMisto.filter(
      r => r.tipo === "publica" && (r.html.includes(alfa.email) || r.html.includes("app-shell"))
    ).length;
    const privadasSemSessao = resMisto.filter(
      r => r.tipo === "privada" && !r.html.includes("Meu painel")
    ).length;

    checar("página pública nunca sai com sessão de alguém", publicasComSessao === 0,
      publicasComSessao + " contaminada(s)");
    checar("página privada nunca sai sem a sessão", privadasSemSessao === 0,
      privadasSemSessao + " sem sessão");

    console.log("\nConfiguração do site não vaza para quem não é admin:");

    const comuns = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(BASE + "/admin/settings", {
          redirect: "manual",
          headers: { Accept: "text/html", Cookie: "token=" + beta.token },
        }).then(async r => ({ status: r.status, html: await r.text() }))
      )
    );

    // O que importa é o CONTEÚDO, não o código. Numa primeira versão este
    // teste olhava só o status e acusou falha de autorização onde não havia:
    // o acesso era negado corretamente, mas a página de erro saía com 200.
    // Conferindo os dois, o teste distingue "vazou dado" de "código errado".
    const comConfig = comuns.filter(r =>
      /name="main_domain"|name="fb_capi_token"|settings-tab/.test(r.html)
    ).length;

    checar("usuário comum nunca recebe a configuração do site", comConfig === 0,
      comConfig + " resposta(s) com campos do painel");
    checar("e a recusa vem com código de erro, não 200",
      comuns.every(r => r.status >= 400),
      comuns.map(r => r.status).join(","));

  } finally {
    const knexFim = require("../server/knex");
    for (const c of contas) {
      const u = await knexFim("users").where("email", c.email).first();
      if (u) {
        const links = await knexFim("links").where("user_id", u.id).select("id");
        if (links.length) {
          await knexFim("visits").whereIn("link_id", links.map(l => l.id)).del();
        }
        await knexFim("links").where("user_id", u.id).del();
        await knexFim("users").where("id", u.id).del();
      }
    }
    console.log("\nContas de teste removidas: " + contas.length);
    await knexFim.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
