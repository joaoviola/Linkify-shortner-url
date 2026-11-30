/**
 * Valida os dados estruturados e o SEO da página inicial.
 *
 *   node validar-seo.js http://localhost:3000/
 */
const base = process.argv[2] || "http://localhost:3000/";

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

(async () => {
  const res = await fetch(base, { headers: { Accept: "text/html" } });
  const html = await res.text();

  console.log("Dados estruturados (JSON-LD):");

  const blocos = [...html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g
  )].map(m => m[1]);

  checar("três blocos de JSON-LD presentes", blocos.length === 3, blocos.length + " encontrados");

  const tipos = [];
  for (let i = 0; i < blocos.length; i++) {
    try {
      // desfaz o escape de "</" aplicado na geração
      const obj = JSON.parse(blocos[i].replace(/<\\\//g, "</"));
      tipos.push(obj["@type"]);
      checar("bloco " + (i + 1) + " (" + obj["@type"] + ") é JSON válido", true);
    } catch (error) {
      checar("bloco " + (i + 1) + " é JSON válido", false, error.message);
    }
  }

  checar("tem WebSite com caixa de busca", tipos.includes("WebSite"));
  checar("tem WebApplication", tipos.includes("WebApplication"));
  checar("tem FAQPage", tipos.includes("FAQPage"));

  // o FAQPage precisa das perguntas de verdade
  const faqBloco = blocos
    .map(b => { try { return JSON.parse(b.replace(/<\\\//g, "</")); } catch { return null; } })
    .find(o => o && o["@type"] === "FAQPage");

  checar(
    "FAQPage tem ao menos 5 perguntas",
    faqBloco && faqBloco.mainEntity && faqBloco.mainEntity.length >= 5,
    faqBloco ? (faqBloco.mainEntity || []).length + " perguntas" : "bloco ausente"
  );

  checar(
    "toda pergunta tem resposta preenchida",
    faqBloco && faqBloco.mainEntity.every(q => q.acceptedAnswer && q.acceptedAnswer.text)
  );

  console.log("\nSEO da página:");

  // casa <summary ...> com atributos: a interface nova põe classes na tag, e
  // procurar "<summary>" exato passou a contar zero numa página que tem sete
  const perguntasNaTela = (html.match(/<summary[\s>]/g) || []).length;
  checar(
    "as mesmas perguntas aparecem na página (não só no schema)",
    perguntasNaTela >= 5,
    perguntasNaTela + " na tela"
  );

  checar(
    "FAQ do schema e da tela têm a mesma quantidade",
    faqBloco && faqBloco.mainEntity.length === perguntasNaTela,
    (faqBloco ? faqBloco.mainEntity.length : 0) + " no schema vs " + perguntasNaTela + " na tela"
  );

  const h1 = (html.match(/<h1[^>]*>/g) || []).length;
  checar("exatamente um <h1>", h1 === 1, h1 + " encontrados");

  checar("meta description presente", /<meta name="description" content="[^"]{30,}"/.test(html));
  checar("canonical presente", /<link rel="canonical"/.test(html));
  checar("og:title presente", /<meta property="og:title"/.test(html));
  checar("og:image presente", /<meta property="og:image"/.test(html));
  checar("twitter:card presente", /<meta name="twitter:card"/.test(html));
  checar("lang pt-BR", /<html lang="pt-BR">/.test(html));
  checar("indexável (index, follow)", /content="index, follow"/.test(html));

  console.log("\n" + passou + " passaram, " + falhou + " falharam.");

  // process.exit() aqui abortaria o processo com a conexão do fetch ainda
  // aberta — no Windows isso dispara uma asserção do libuv e o código de saída
  // sai errado, quebrando a cadeia de testes do npm. Definir exitCode deixa o
  // Node encerrar sozinho, depois de fechar os handles.
  process.exitCode = falhou > 0 ? 1 : 0;
})().catch(e => {
  console.error("Erro:", e.message);
  process.exitCode = 1;
});
