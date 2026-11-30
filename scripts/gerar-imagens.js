/**
 * Gera as imagens da marca (favicons e cartão de compartilhamento) em azul.
 *
 * O projeto não tem sharp, canvas nem nenhum rasterizador, e instalar um só
 * para gerar seis arquivos estáticos seria caro. Como a marca é feita de
 * segmentos de reta e arcos de círculo, dá para rasterizar por distância: para
 * cada pixel, calcula-se a menor distância até a forma e isso vira a cobertura
 * (o que produz antialiasing de graça). O PNG sai com zlib, que é do Node.
 */
const zlib = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");

const AZUL = [37, 99, 235];       // #2563eb, a cor de destaque padrão
const AZUL_FUNDO = [29, 78, 216]; // #1d4ed8, um tom abaixo para o cartão
const BRANCO = [255, 255, 255];

// ------------------------------------------------------------------ tela ---

function tela(w, h, cor) {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    px[i * 4] = cor[0];
    px[i * 4 + 1] = cor[1];
    px[i * 4 + 2] = cor[2];
    px[i * 4 + 3] = 255;
  }
  return { w, h, px };
}

function misturar(t, x, y, cor, alfa) {
  if (alfa <= 0 || x < 0 || y < 0 || x >= t.w || y >= t.h) return;
  const i = (y * t.w + x) * 4;
  const a = Math.min(1, alfa);
  for (let c = 0; c < 3; c++) {
    t.px[i + c] = Math.round(t.px[i + c] * (1 - a) + cor[c] * a);
  }
}

// ------------------------------------------------------------- distâncias ---

function distSegmento(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Distância até um arco de círculo delimitado por dois ângulos. */
function distArco(px, py, cx, cy, r, a0, a1) {
  let ang = Math.atan2(py - cy, px - cx);
  // normaliza o ângulo para dentro da faixa [a0, a0 + 2pi)
  while (ang < a0) ang += Math.PI * 2;
  if (ang <= a1) return Math.abs(Math.hypot(px - cx, py - cy) - r);
  // fora da faixa: a menor distância é até uma das pontas
  const p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)];
  const p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
  return Math.min(Math.hypot(px - p0[0], py - p0[1]), Math.hypot(px - p1[0], py - p1[1]));
}

/**
 * Pinta a união de várias formas com um traço de espessura `w`.
 *
 * A cobertura é a distância convertida em alfa numa faixa de 1px, o que
 * suaviza a borda. Sem isso a marca fica serrilhada, que é exatamente o
 * aspecto de imagem improvisada que se quer evitar.
 */
function traçar(t, formas, w, cor, caixa) {
  const meio = w / 2;
  const x0 = Math.max(0, Math.floor(caixa[0]));
  const y0 = Math.max(0, Math.floor(caixa[1]));
  const x1 = Math.min(t.w, Math.ceil(caixa[2]));
  const y1 = Math.min(t.h, Math.ceil(caixa[3]));

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      let d = Infinity;
      for (const f of formas) {
        d = Math.min(d, f(x + 0.5, y + 0.5));
        if (d < meio - 1) break;
      }
      const alfa = Math.min(1, Math.max(0, meio - d + 0.5));
      if (alfa > 0) misturar(t, x, y, cor, alfa);
    }
  }
}

// ----------------------------------------------------------------- marca ---

/**
 * A marca do logo.svg, nas mesmas coordenadas (grade de 48), transformada
 * para a posição e escala pedidas. Manter a mesma geometria do SVG é o que
 * garante que o favicon e o cartão não pareçam de outra marca.
 */
function formasDaMarca(ox, oy, escala) {
  const X = v => ox + v * escala;
  const Y = v => oy + v * escala;
  const R = 9.2 * escala;

  // centros dos dois arcos: corda quase igual ao diâmetro, então o centro
  // fica praticamente no meio da corda (ver comentário do logo.svg)
  const c1 = [X(35.5), Y(15.5)];
  const c2 = [X(12.5), Y(32.5)];

  return [
    (x, y) => distSegmento(x, y, X(19), Y(29), X(29), Y(19)),

    // elo superior direito
    (x, y) => distSegmento(x, y, X(24.5), Y(13.5), X(29), Y(9)),
    (x, y) => distArco(x, y, c1[0], c1[1], R, -Math.PI * 0.75, Math.PI * 0.25),
    (x, y) => distSegmento(x, y, X(42), Y(22), X(37.5), Y(26.5)),

    // elo inferior esquerdo
    (x, y) => distSegmento(x, y, X(23.5), Y(34.5), X(19), Y(39)),
    (x, y) => distArco(x, y, c2[0], c2[1], R, Math.PI * 0.25, Math.PI * 1.25),
    (x, y) => distSegmento(x, y, X(6), Y(26), X(10.5), Y(21.5)),
  ];
}

// -------------------------------------------------------------- wordmark ---

/**
 * "LINKIFY" desenhado com segmentos de reta.
 *
 * Todas as sete letras são formadas só por retas — não há curva em L, I, N, K,
 * F nem Y. Por isso o mesmo rasterizador de traço serve, e não é preciso
 * embutir uma fonte só para gerar um arquivo de imagem.
 *
 * Cada letra vive numa grade de 6 de largura por 10 de altura.
 */
const LETRAS = {
  L: { w: 5, s: [[0, 0, 0, 10], [0, 10, 5, 10]] },
  // o "I" é um traço só: dar a ele a mesma largura das outras abriria um vão
  // grande de cada lado e a palavra sairia com espaçamento irregular
  I: { w: 0, s: [[0, 0, 0, 10]] },
  N: { w: 5, s: [[0, 10, 0, 0], [0, 0, 5, 10], [5, 10, 5, 0]] },
  K: { w: 5, s: [[0, 0, 0, 10], [5, 0, 0.4, 5.2], [0.4, 4.8, 5, 10]] },
  F: { w: 5, s: [[0, 10, 0, 0], [0, 0, 5, 0], [0, 5, 4, 5]] },
  Y: { w: 5, s: [[0, 0, 2.5, 5], [5, 0, 2.5, 5], [2.5, 5, 2.5, 10]] },
};

function formasDoTexto(texto, ox, oy, escala, tracking) {
  const formas = [];
  let x = ox;
  for (const ch of texto) {
    for (const [x1, y1, x2, y2] of LETRAS[ch].s) {
      // `x` precisa entrar na IIFE junto com as coordenadas: ele avança a cada
      // letra, e uma closure sobre a variável faria todas as sete letras serem
      // desenhadas na última posição, empilhadas num borrão só.
      formas.push(((bx, a, b, c, d) => (px, py) =>
        distSegmento(px, py, bx + a * escala, oy + b * escala, bx + c * escala, oy + d * escala)
      )(x, x1, y1, x2, y2));
    }
    // avanço proporcional à largura real da letra, não fixo
    x += (LETRAS[ch].w + tracking) * escala;
  }
  return { formas, largura: x - ox - tracking * escala };
}

// -------------------------------------------------------------------- PNG ---

function crc32(buf) {
  let c, tabela = crc32.tabela;
  if (!tabela) {
    tabela = crc32.tabela = [];
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabela[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = tabela[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function bloco(tipo, dados) {
  const comprimento = Buffer.alloc(4);
  comprimento.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "ascii"), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([comprimento, corpo, crc]);
}

function paraPNG(t) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(t.w, 0);
  ihdr.writeUInt32BE(t.h, 4);
  ihdr[8] = 8;  // bits por canal
  ihdr[9] = 6;  // RGBA
  // cada linha do PNG começa com um byte de filtro; 0 = sem filtro
  const bruto = Buffer.alloc(t.h * (1 + t.w * 4));
  for (let y = 0; y < t.h; y++) {
    bruto[y * (1 + t.w * 4)] = 0;
    Buffer.from(t.px.buffer, y * t.w * 4, t.w * 4)
      .copy(bruto, y * (1 + t.w * 4) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", zlib.deflateSync(bruto, { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

/** Canto arredondado: recorta o fundo fora do raio. */
function arredondar(t, raio) {
  for (let y = 0; y < t.h; y++) {
    for (let x = 0; x < t.w; x++) {
      const dx = Math.max(raio - x - 0.5, x + 0.5 - (t.w - raio), 0);
      const dy = Math.max(raio - y - 0.5, y + 0.5 - (t.h - raio), 0);
      const d = Math.hypot(dx, dy);
      if (d > raio) t.px[(y * t.w + x) * 4 + 3] = 0;
      else if (d > raio - 1) {
        t.px[(y * t.w + x) * 4 + 3] = Math.round(255 * (raio - d));
      }
    }
  }
}

// ------------------------------------------------------------------ saída ---

// node scripts/gerar-imagens.js   (ou passe outra pasta como argumento)
const imagens = process.argv[2] || path.join(__dirname, "..", "static", "images");

function favicon(tamanho) {
  const t = tela(tamanho, tamanho, AZUL);
  const escala = tamanho / 48;
  // a marca ocupa 70% do quadro, centralizada
  const m = 0.72;
  const off = (tamanho * (1 - m)) / 2;
  traçar(
    t,
    formasDaMarca(off, off, escala * m),
    Math.max(1.6, tamanho * 0.095),
    BRANCO,
    [0, 0, tamanho, tamanho]
  );
  arredondar(t, tamanho * 0.22);
  return paraPNG(t);
}

function cartao() {
  const W = 1200;
  const H = 630;
  const t = tela(W, H, AZUL_FUNDO);

  // marca grande à esquerda do conjunto, wordmark à direita
  const escalaMarca = 4.6;
  const larguraMarca = 48 * escalaMarca;
  const escalaTexto = 7.6;
  const tracking = 2.6;
  const vao = 52;

  // mede antes de posicionar, para o conjunto ficar centrado de verdade
  const larguraTexto = formasDoTexto("LINKIFY", 0, 0, escalaTexto, tracking).largura;

  const total = larguraMarca + vao + larguraTexto;
  const x0 = (W - total) / 2;
  const yMarca = H / 2 - larguraMarca / 2 - 26;

  traçar(t, formasDaMarca(x0, yMarca, escalaMarca), 21, BRANCO,
    [x0 - 30, yMarca - 30, x0 + larguraMarca + 30, yMarca + larguraMarca + 30]);

  const yTexto = H / 2 - 5 * escalaTexto - 26;
  const texto = formasDoTexto("LINKIFY", x0 + larguraMarca + vao, yTexto, escalaTexto, tracking);
  traçar(t, texto.formas, 15, BRANCO,
    [x0 + larguraMarca, yTexto - 25, W, yTexto + 10 * escalaTexto + 25]);

  // régua fina abaixo, só para o cartão não terminar em vazio
  const yRegua = H / 2 + 108;
  traçar(t, [(x, y) => distSegmento(x, y, W / 2 - 190, yRegua, W / 2 + 190, yRegua)],
    6, [147, 197, 253], [W / 2 - 220, yRegua - 12, W / 2 + 220, yRegua + 12]);

  return paraPNG(t);
}

for (const tam of [16, 32, 196]) {
  fs.writeFileSync(path.join(imagens, `favicon-${tam}x${tam}.png`), favicon(tam));
}
fs.writeFileSync(path.join(imagens, "logo.png"), favicon(64));
fs.writeFileSync(path.join(imagens, "card.png"), cartao());
console.log("imagens geradas em", imagens);
