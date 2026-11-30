/**
 * Prova que salvar e eliminar no painel do admin realmente persiste.
 *
 * Existe por um defeito concreto: apagar o conteúdo de um campo gravava vazio
 * no banco, mas a leitura tratava vazio como "nunca configurado" e devolvia o
 * valor padrão. A tela recarregava com o valor antigo e parecia que salvar não
 * funcionava — 13 campos sofriam disso.
 *
 * Cada verificação aqui usa a MESMA rota que o formulário usa, e confere o
 * resultado relendo do servidor, não da resposta do salvamento.
 *
 *   node test/admin.test.js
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

let token;

async function post(caminho, dados) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(dados)) {
    if (Array.isArray(v)) v.forEach(item => body.append(k, item));
    else body.set(k, v);
  }

  const res = await fetch(BASE + caminho, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "text/html",
      "Cookie": "token=" + token,
    },
    body: body.toString(),
  });
  return { status: res.status, html: await res.text() };
}

/** Relê o valor direto do banco — a fonte da verdade. */
async function noBanco(chave) {
  const knex = require("../server/knex");
  const row = await knex("settings").where("key", chave).first();
  return row ? row.value : undefined;
}

/** Relê o valor como o painel exibe, numa requisição nova. */
async function naTela(grupo, nome) {
  const res = await fetch(BASE + "/admin/settings?grupo=" + grupo + "&t=" + Date.now(), {
    headers: { "Accept": "text/html", "Cookie": "token=" + token },
  });
  const html = await res.text();
  const re = new RegExp('name="' + nome + '"[^>]*value="([^"]*)"');
  const m = html.match(re);
  return m ? m[1] : null;
}

async function main() {
  const utils = require("../server/utils");
  const knex = require("../server/knex");

  const admin = await knex("users").where("role", "ADMIN").first();
  if (!admin) throw new Error("Nenhum administrador cadastrado. Acesse /create-admin.");
  token = utils.signToken(admin);

  console.log("Servidor: " + BASE + "\n");

  // Guarda o estado para devolver no fim.
  //
  // Precisa listar TODO campo que o teste escreve, inclusive os que ele só
  // preenche de passagem para o formulário ficar completo. Faltou
  // site_description aqui numa primeira versão: o teste o deixava com um texto
  // curto e o teste de SEO, que exige 30+ caracteres na meta description,
  // passava a falhar — uma suíte sabotando a outra.
  const CHAVES_TOCADAS = [
    "site_name",
    "site_tagline",
    "site_description",
    "site_theme_color",
    "footer_text",
    "footer_show_terms",
    "allow_indexing",
    "robots_txt",
    "ads_txt",
    "head_scripts",
    "terms_content",
    "privacy_content",
    "cookies_content",
    "cookie_banner_enabled",
    "cookie_banner_text",
    "mail_enabled",
    "mail_host",
    "mail_port",
    "mail_secure",
    "mail_user",
    "mail_password",
    "mail_from",
    "report_email",
    "contact_email",
  ];

  const original = {};
  for (const chave of CHAVES_TOCADAS) {
    original[chave] = await noBanco(chave);
  }

  try {
    console.log("Salvar um valor:");

    const marca = "VALOR-" + Date.now();
    await post("/api/admin/settings", {
      grupo: "identidade",
      campos: "site_name,site_tagline,site_description,site_theme_color",
      site_name: "Linky",
      site_tagline: marca,
      site_description: "descricao",
      site_theme_color: "#2563eb",
    });

    checar("o valor chega ao banco", (await noBanco("site_tagline")) === marca);
    checar("o painel exibe o valor salvo", (await naTela("identidade", "site_tagline")) === marca);

    console.log("\nApagar um campo (o defeito relatado):");

    await post("/api/admin/settings", {
      grupo: "identidade",
      campos: "site_name,site_tagline,site_description,site_theme_color",
      site_name: "Linky",
      site_tagline: "",
      site_description: "descricao",
      site_theme_color: "#2563eb",
    });

    checar(
      "o campo apagado grava vazio no banco",
      (await noBanco("site_tagline")) === "",
      JSON.stringify(await noBanco("site_tagline"))
    );
    checar(
      "o campo apagado CONTINUA vazio ao reabrir o painel",
      (await naTela("identidade", "site_tagline")) === "",
      "exibido: " + JSON.stringify(await naTela("identidade", "site_tagline")) +
      " (se voltou o padrão, o defeito reapareceu)"
    );

    const settings = require("../server/settings");
    await settings.load(true);
    checar("a leitura interna respeita o vazio", settings.get("site_tagline") === "");

    console.log("\nApagar o texto do rodapé:");

    await post("/api/admin/settings", {
      grupo: "rodape",
      campos: "footer_text,footer_show_terms,terms_content,privacy_content,cookies_content,cookie_banner_enabled,cookie_banner_text",
      footer_text: "",
      footer_show_terms: "on",
      terms_content: "",
      privacy_content: "",
      cookies_content: "",
      cookie_banner_text: "",
    });

    checar("o texto do rodapé fica vazio", (await noBanco("footer_text")) === "");
    checar("o rodapé não exibe texto antigo", (await naTela("rodape", "footer_text")) === "");

    console.log("\nDesmarcar uma opção:");

    await post("/api/admin/settings", {
      grupo: "indexacao",
      campos: "allow_indexing,robots_txt,ads_txt,head_scripts",
      robots_txt: "",
      ads_txt: "",
      head_scripts: "",
      // allow_indexing ausente = desmarcado
    });

    checar("a opção desmarcada grava false", (await noBanco("allow_indexing")) === "false");

    await settings.load(true);
    checar("a leitura devolve false, não o padrão", settings.get("allow_indexing") === false);

    console.log("\nSenha em branco preserva a senha salva:");

    const knexSenha = require("../server/knex");
    await knexSenha("settings").where("key", "mail_password").update({ value: "senha-guardada" });
    await settings.load(true);

    await post("/api/admin/settings", {
      grupo: "email",
      campos: "mail_enabled,mail_host,mail_port,mail_secure,mail_user,mail_password,mail_from,report_email,contact_email",
      mail_host: "smtp.exemplo.com",
      mail_port: "587",
      mail_user: "u@exemplo.com",
      mail_password: "",
      mail_from: "",
      report_email: "",
      contact_email: "",
    });

    checar(
      "senha enviada em branco não apaga a senha salva",
      (await noBanco("mail_password")) === "senha-guardada",
      JSON.stringify(await noBanco("mail_password"))
    );

    console.log("\nRede de anúncio: adicionar, desativar, editar, excluir:");

    const nome = "Rede Teste " + Date.now();
    const criada = await post("/api/admin/anuncios", {
      name: nome,
      provider: "adsterra",
      position: ["intersticial_topo", "pos_encurtador"],
      script_head: "",
      script_body: "<div>unidade</div>",
      enabled: "on",
      sort_order: "0",
    });

    checar("a rede é criada", criada.html.includes("adicionada"), "status " + criada.status);

    const q = require("../server/queries");
    let redes = await q.adNetwork.getAll();
    const rede = redes.find(r => r.name === nome);

    checar("a rede aparece na lista relida do banco", !!rede);
    checar("as duas posições foram guardadas", rede && rede.positions.length === 2,
      rede ? rede.positions.join(",") : "-");

    if (rede) {
      await post("/api/admin/anuncios/" + rede.id + "/alternar", {});
      let depois = await q.adNetwork.find(rede.id);
      checar("desativar persiste", depois.enabled === false);
      checar("desativar NÃO apaga o código", depois.script_body === "<div>unidade</div>");

      await post("/api/admin/anuncios/" + rede.id, {
        name: nome + " editada",
        provider: "adsterra",
        position: ["intersticial_meio"],
        script_head: "",
        script_body: "<div>nova unidade</div>",
        enabled: "on",
        sort_order: "3",
      });

      depois = await q.adNetwork.find(rede.id);
      checar("editar persiste o nome", depois.name === nome + " editada", depois.name);
      checar("editar persiste o código", depois.script_body === "<div>nova unidade</div>");
      checar("editar persiste a posição", depois.positions.join(",") === "intersticial_meio",
        depois.positions.join(","));
      checar("editar persiste a ordem", Number(depois.sort_order) === 3, String(depois.sort_order));

      const res = await fetch(BASE + "/api/admin/anuncios/" + rede.id, {
        method: "DELETE",
        headers: { "Accept": "text/html", "Cookie": "token=" + token },
      });
      checar("excluir responde ok", res.status === 200, "status " + res.status);

      const sumiu = await q.adNetwork.find(rede.id);
      checar("a rede excluída desaparece do banco", sumiu === null);

      redes = await q.adNetwork.getAll();
      checar("a rede excluída não volta na lista", !redes.some(r => r.id === rede.id));
    }

  } finally {
    // devolve o estado anterior
    const knexFim = require("../server/knex");
    for (const [k, v] of Object.entries(original)) {
      if (v === undefined) {
        // Não havia linha antes: o teste criou uma. Atualizar não serviria —
        // "pular quando era undefined" foi o que deixou site_name gravado como
        // "Linky" depois de uma rodada, e o nome do site ficou assim no painel
        // até alguém notar. Restaurar significa apagar a linha.
        await knexFim("settings").where("key", k).del();
        continue;
      }
      await knexFim("settings").where("key", k).update({ value: v });
    }
    await knexFim("ad_networks").where("name", "like", "Rede Teste %").del();

    /**
     * Devolver as linhas ao banco não basta.
     *
     * O servidor guarda as configurações num cache em memória com 15 segundos
     * de validade — ele precisa ser síncrono porque utils.getShortURL() lê a
     * cada redirecionamento. Escrevendo direto no banco, o processo do servidor
     * continua servindo os valores do teste até o cache vencer, e a suíte
     * seguinte lê estado errado: foi assim que test/seo.test.js passou a
     * reprovar "indexável" logo depois deste arquivo rodar.
     *
     * settings.save() termina chamando load(true), que recarrega o cache
     * inteiro. Então um único POST pela mesma rota do formulário, com os
     * valores já restaurados, sincroniza tudo de uma vez.
     */
    const grupo = "identidade";
    const campos = ["site_name", "site_tagline", "site_description", "site_theme_color"];
    const atuais = {};
    for (const chave of campos) {
      const row = await knexFim("settings").where("key", chave).first();
      atuais[chave] = row ? row.value : "";
    }
    await post("/api/admin/settings", { grupo, campos: campos.join(","), ...atuais });

    console.log("\nEstado anterior restaurado (banco e cache do servidor).");
    await knexFim.destroy();
  }

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");
  process.exitCode = falhou > 0 ? 1 : 0;
}

main().catch(error => {
  console.error("\nErro: " + (error.message || error));
  process.exitCode = 1;
});
