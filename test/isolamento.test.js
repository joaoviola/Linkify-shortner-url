/**
 * Prova que um usuário não acessa os dados de outro.
 *
 * Sobe nada: usa o servidor que já estiver rodando em BASE (padrão
 * http://localhost:3000). Cria dois usuários de teste pela API de admin, roda
 * as tentativas de acesso cruzado e apaga os dois no final — inclusive se algum
 * teste falhar.
 *
 * Uso:
 *   node test/isolamento.test.js
 *   BASE=https://links.seudominio.com node test/isolamento.test.js
 *
 * Precisa de um administrador já cadastrado. O token de admin é assinado
 * localmente com o JWT_SECRET do .env, então o script roda na mesma máquina do
 * servidor.
 */
const BASE = process.env.BASE || "http://localhost:3000";

const SENHA = "SenhaDeTeste123";
const EMAIL_A = "teste-isolamento-a@exemplo.invalido";
const EMAIL_B = "teste-isolamento-b@exemplo.invalido";

let passou = 0;
let falhou = 0;

function checar(descricao, condicao, detalhe) {
  if (condicao) {
    passou++;
    console.log("  OK    " + descricao);
  } else {
    falhou++;
    console.log(" FALHA  " + descricao + (detalhe ? "  -> " + detalhe : ""));
  }
}

async function req(caminho, { metodo = "GET", token, corpo, json = true } = {}) {
  const headers = {};
  if (json) headers["Accept"] = "application/json";
  if (token) headers["Cookie"] = "token=" + token;
  if (corpo) headers["Content-Type"] = "application/x-www-form-urlencoded";

  const res = await fetch(BASE + caminho, {
    method: metodo,
    headers,
    body: corpo ? new URLSearchParams(corpo).toString() : undefined,
    redirect: "manual",
  });

  const texto = await res.text();
  let dados = null;
  try { dados = JSON.parse(texto); } catch {}
  return { status: res.status, texto, dados };
}

function tokenDoCookie(setCookie) {
  if (!setCookie) return null;
  const m = /token=([^;]+)/.exec(setCookie);
  return m ? m[1] : null;
}

async function login(email, senha) {
  const res = await fetch(BASE + "/api/auth/login", {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ email, password: senha }).toString(),
    redirect: "manual",
  });
  const dados = await res.json().catch(() => null);
  // a API devolve o token no corpo; o site usa cookie
  return dados?.token || tokenDoCookie(res.headers.get("set-cookie"));
}

async function main() {
  // token de admin assinado na hora, para não depender da senha de ninguém
  const utils = require("../server/utils");
  const knex = require("../server/knex");

  const admin = await knex("users").where("role", "ADMIN").first();
  if (!admin) {
    console.error("Nenhum administrador cadastrado. Acesse /create-admin primeiro.");
    process.exit(1);
  }
  const tokenAdmin = utils.signToken(admin);

  console.log("Servidor: " + BASE);
  console.log("Admin usado: " + admin.email + "\n");

  // limpa sobras de uma execução anterior interrompida
  await knex("users").whereIn("email", [EMAIL_A, EMAIL_B]).del();

  try {
    // ---------------------------------------------------- preparação ----
    for (const email of [EMAIL_A, EMAIL_B]) {
      const r = await req("/api/users/admin", {
        metodo: "POST",
        token: tokenAdmin,
        corpo: { email, password: SENHA, verified: "true" },
      });
      if (r.status !== 201 && r.status !== 200) {
        throw new Error("Não foi possível criar " + email + " (status " + r.status + "): " + r.texto.slice(0, 200));
      }
    }

    const tokenA = await login(EMAIL_A, SENHA);
    const tokenB = await login(EMAIL_B, SENHA);
    if (!tokenA || !tokenB) throw new Error("Falha ao autenticar os usuários de teste.");

    // A cria um link
    const criado = await req("/api/links", {
      metodo: "POST",
      token: tokenA,
      corpo: { target: "https://exemplo.invalido/pagina-do-usuario-a" },
    });
    if (criado.status !== 200 && criado.status !== 201) {
      throw new Error("A não conseguiu criar link (status " + criado.status + "): " + criado.texto.slice(0, 200));
    }

    const linkDeA = criado.dados;
    const uuidDeA = linkDeA?.id;
    const enderecoDeA = linkDeA?.address;
    if (!uuidDeA) throw new Error("Resposta da criação sem id: " + criado.texto.slice(0, 200));

    console.log("Link do usuário A: " + enderecoDeA + " (uuid " + uuidDeA + ")\n");
    console.log("Tentativas de acesso cruzado:");

    // ------------------------------------------------------- listagem ----
    const listaB = await req("/api/links", { token: tokenB });
    const bVeLinkDeA = JSON.stringify(listaB.dados || {}).includes(uuidDeA);
    checar("B não vê o link de A na listagem", !bVeLinkDeA, "status " + listaB.status);

    const listaA = await req("/api/links", { token: tokenA });
    const aVeOProprio = JSON.stringify(listaA.dados || {}).includes(uuidDeA);
    checar("A continua vendo o próprio link", aVeOProprio, "status " + listaA.status);

    // -------------------------------------------------------- edição ----
    const editaB = await req("/api/links/" + uuidDeA, {
      metodo: "PATCH",
      token: tokenB,
      corpo: { target: "https://invasor.invalido", address: enderecoDeA },
    });
    checar("B não edita o link de A", editaB.status >= 400, "status " + editaB.status);

    // ---------------------------------------------------- estatística ----
    const statsB = await req("/api/links/" + uuidDeA + "/stats", { token: tokenB });
    checar("B não lê as estatísticas do link de A", statsB.status >= 400, "status " + statsB.status);

    const statsA = await req("/api/links/" + uuidDeA + "/stats", { token: tokenA });
    checar("A lê as estatísticas do próprio link", statsA.status === 200, "status " + statsA.status);

    // ------------------------------------------- páginas HTML internas ----
    const paginaEdicaoB = await req("/link/edit/" + uuidDeA, { token: tokenB, json: false });
    const vazouDestino = paginaEdicaoB.texto.includes("pagina-do-usuario-a");
    checar("a tela de edição não entrega o link de A para B", !vazouDestino, "status " + paginaEdicaoB.status);

    const dialogoB = await req("/confirm-link-delete?id=" + uuidDeA, { token: tokenB, json: false });
    const vazouNoDialogo = dialogoB.texto.includes(enderecoDeA);
    checar("o diálogo de exclusão não entrega o link de A para B", !vazouNoDialogo, "status " + dialogoB.status);

    // ------------------------------------------------- dados da conta ----
    const contaB = await req("/api/users", { token: tokenB });
    const emailCruzado = (contaB.dados?.email || "") === EMAIL_A;
    checar("B vê apenas os próprios dados de conta", !emailCruzado && contaB.dados?.email === EMAIL_B, "email " + contaB.dados?.email);

    // --------------------------------------------- rotas de administração ----
    for (const rota of ["/api/links/admin", "/api/users/admin", "/api/domains/admin"]) {
      const r = await req(rota, { token: tokenB });
      checar("B (usuário comum) é barrado em " + rota, r.status === 401 || r.status === 403, "status " + r.status);
    }

    const salvarConfig = await req("/api/admin/settings", {
      metodo: "POST",
      token: tokenB,
      corpo: { grupo: "identidade", campos: "site_name", site_name: "Invadido" },
    });
    checar("B não altera as configurações do site", salvarConfig.status === 401 || salvarConfig.status === 403, "status " + salvarConfig.status);

    // --------------------------------------------------------- exclusão ----
    const apagaB = await req("/api/links/" + uuidDeA, { metodo: "DELETE", token: tokenB });
    checar("B não exclui o link de A", apagaB.status >= 400, "status " + apagaB.status);

    const aindaExiste = await req("/api/links", { token: tokenA });
    checar("o link de A sobreviveu à tentativa", JSON.stringify(aindaExiste.dados || {}).includes(uuidDeA));

    // sem token nenhum
    const semToken = await req("/api/links");
    checar("sem autenticação a listagem é barrada", semToken.status >= 400, "status " + semToken.status);

  } finally {
    // ------------------------------------------------------- limpeza ----
    const removidos = await knex("users").whereIn("email", [EMAIL_A, EMAIL_B]).del();
    console.log("\nUsuários de teste removidos: " + removidos);
    await knex.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exit(falhou > 0 ? 1 : 0);
}

main().catch(function (error) {
  console.error("\nErro na execução do teste:");
  console.error(error.message || error);
  process.exit(1);
});
