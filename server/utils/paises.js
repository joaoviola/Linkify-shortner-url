/**
 * Transforma os códigos de país guardados nas visitas em algo legível.
 *
 * O relatório já tinha um mapa-múndi, mas o mapa só pinta: para saber de onde
 * veio o clique era preciso passar o mouse país por país, e as visitas sem
 * país identificado ("unknown") não apareciam em lugar nenhum — o mapa ficava
 * em branco e dava a impressão de que nada estava sendo registrado.
 *
 * Os nomes vêm do Intl, que faz parte do Node: embutir uma tabela com os 249
 * territórios seria um arquivo grande para manter e ficaria desatualizado.
 */

// uma instância só; criar um DisplayNames por linha da tabela é caro
let nomes = null;
try {
  nomes = new Intl.DisplayNames(["pt-BR"], { type: "region" });
} catch {
  // ambiente sem dados de localização (build mínimo do Node): cai no código
  nomes = null;
}

/** "BR" -> "Brasil". Devolve o próprio código quando não souber traduzir. */
function nomeDoPais(codigo) {
  const cod = String(codigo || "").toUpperCase();
  if (!cod || cod === "UNKNOWN" || cod.length !== 2) return "Não identificado";

  try {
    const nome = nomes && nomes.of(cod);
    // o Intl devolve o próprio código quando não reconhece a região
    return nome && nome !== cod ? nome : cod;
  } catch {
    return cod;
  }
}

/**
 * "BR" -> 🇧🇷
 *
 * A bandeira é formada por dois "indicadores regionais", que são as letras
 * A-Z deslocadas para um bloco próprio do Unicode. Não é imagem: não pesa no
 * carregamento e acompanha a fonte do sistema.
 */
function bandeira(codigo) {
  const cod = String(codigo || "").toUpperCase();
  if (cod.length !== 2 || !/^[A-Z]{2}$/.test(cod)) return "🏳";

  return String.fromCodePoint(
    ...[...cod].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)
  );
}

/**
 * Converte { br: 12, us: 3, unknown: 2 } na lista ordenada que a tabela usa.
 *
 * "Não identificado" vai sempre para o fim, mesmo sendo a maior fatia: é
 * ausência de dado, não um resultado, e deixá-lo no topo esconderia os países
 * reais logo abaixo.
 */
function listar(contagem) {
  /**
   * Aceita as duas formas que circulam no projeto.
   *
   * query.visit.find devolve [{ name, value }], já ordenado e com os países
   * zerados incluídos; o acumulador interno usa { br: 3 }. Tratar só o objeto
   * fazia Object.entries() devolver os índices do array ("0", "1"), e a tabela
   * saía com países chamados "0" e "1" — um erro que passa calado porque o
   * tipo continua sendo uma lista de pares.
   */
  const entradas = Array.isArray(contagem)
    ? contagem.map(item => [item.name, item.value])
    : Object.entries(contagem || {});

  // países sem nenhum clique vêm na lista; não têm o que informar
  const comCliques = entradas.filter(([, n]) => Number(n) > 0);
  if (!comCliques.length) return [];

  const total = comCliques.reduce((soma, [, n]) => soma + Number(n), 0) || 1;

  return comCliques
    .map(([codigo, cliques]) => {
      const cod = String(codigo).toUpperCase();
      const desconhecido = cod === "UNKNOWN" || cod.length !== 2;
      return {
        codigo: cod,
        desconhecido,
        bandeira: desconhecido ? "🏳" : bandeira(cod),
        nome: nomeDoPais(cod),
        cliques,
        porcentagem: Math.round((cliques / total) * 1000) / 10,
      };
    })
    .sort((a, b) => {
      if (a.desconhecido !== b.desconhecido) return a.desconhecido ? 1 : -1;
      return b.cliques - a.cliques;
    });
}

module.exports = { nomeDoPais, bandeira, listar };
