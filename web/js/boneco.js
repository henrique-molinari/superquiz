// Desenho do boneco (SVG original), usado pelo celular e pelo telão.
// desenharBoneco() monta uma árvore [etiqueta, atributos, ...filhos]; criarBoneco() a transforma em SVG.

import { validarBoneco, CORES } from './boneco-opcoes.js';

const PADRAO = { cor: CORES[0], chapeu: 'nenhum', luvas: 'nenhuma', rosto: 'feliz', camisa: 'nenhuma' };
const TINTA = '#1c2340';
let serie = 0;

function misturar(cor, alvo, quanto) {
  const canal = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2]
    .map((i) => Math.round(canal(cor, i) * (1 - quanto) + canal(alvo, i) * quanto).toString(16).padStart(2, '0'))
    .join('');
}

const el = (etiqueta, atributos = {}, ...filhos) => [etiqueta, atributos, ...filhos.filter(Boolean)];
const g = (atributos, ...filhos) => el('g', atributos, ...filhos);
const caminho = (d, atributos) => el('path', { d, ...atributos });
const circulo = (cx, cy, r, atributos) => el('circle', { cx, cy, r, ...atributos });
const elipse = (cx, cy, rx, ry, atributos) => el('ellipse', { cx, cy, rx, ry, ...atributos });
const ret = (x, y, width, height, atributos) => el('rect', { x, y, width, height, ...atributos });
const traco = (d, cor = TINTA, largura = 5) => caminho(d, {
  fill: 'none', stroke: cor, 'stroke-width': largura, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
});

const gradiente = (id, claro, escuro) => el('radialGradient', { id, cx: '35%', cy: '30%', r: '80%' },
  el('stop', { offset: '0%', 'stop-color': claro }),
  el('stop', { offset: '100%', 'stop-color': escuro }));

function estrela(cx, cy, r, atributos) {
  const pontos = Array.from({ length: 10 }, (_, i) => {
    const raio = i % 2 ? r * 0.45 : r;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + raio * Math.cos(a)).toFixed(1)},${(cy + raio * Math.sin(a)).toFixed(1)}`;
  });
  return el('polygon', { points: pontos.join(' '), ...atributos });
}

const coracao = (cx, cy, r, cor) => caminho(
  `M${cx} ${cy + r} C${cx - r * 1.6} ${cy - r * 0.1} ${cx - r * 0.8} ${cy - r * 1.3} ${cx} ${cy - r * 0.4}`
  + ` C${cx + r * 0.8} ${cy - r * 1.3} ${cx + r * 1.6} ${cy - r * 0.1} ${cx} ${cy + r} Z`, { fill: cor });

// ---------- rosto (centro da tela em 100,120) ----------

const olho = (x, r = 8) => g({},
  circulo(x, 108, r, { fill: TINTA }), circulo(x - r / 3, 108 - r / 3, r / 3.2, { fill: '#ffffff' }));
const olhos = () => g({}, olho(75), olho(125));
const sorriso = () => traco('M74 134 Q100 160 126 134');

const ROSTOS = {
  feliz: () => [olhos(), sorriso()],
  rindo: () => [
    traco('M65 112 Q75 96 85 112'), traco('M115 112 Q125 96 135 112'),
    caminho('M70 130 H130 Q126 158 100 158 Q74 158 70 130 Z', { fill: TINTA }),
    caminho('M85 151 Q100 140 115 151 Q108 158 100 158 Q92 158 85 151 Z', { fill: '#ff6b81' }),
  ],
  piscando: () => [olho(75), traco('M114 108 Q125 100 136 108'), sorriso()],
  surpreso: () => [
    olho(75, 11), olho(125, 11), elipse(100, 144, 11, 14, { fill: TINTA }),
    traco('M64 88 Q75 82 86 88', TINTA, 4), traco('M114 88 Q125 82 136 88', TINTA, 4),
  ],
  bravo: () => [
    traco('M60 90 L90 104', TINTA, 7), traco('M140 90 L110 104', TINTA, 7),
    olho(77), olho(123), traco('M78 150 Q100 130 122 150'),
  ],
  apaixonado: () => [coracao(75, 108, 15, '#e5254a'), coracao(125, 108, 15, '#e5254a'), sorriso()],
  oculos: () => [
    ret(52, 94, 42, 28, { rx: 11, fill: TINTA }), ret(106, 94, 42, 28, { rx: 11, fill: TINTA }),
    traco('M92 102 Q100 96 108 102'), traco('M60 102 L72 100', '#ffffff', 4), traco('M114 102 L126 100', '#ffffff', 4),
    traco('M80 140 Q104 156 126 136'),
  ],
  sonolento: () => [
    traco('M64 110 Q75 118 86 110'), traco('M114 110 Q125 118 136 110'),
    elipse(100, 142, 9, 7, { fill: TINTA }),
    traco('M139 82 H153 L139 97 H153', '#5b6bd6', 4), traco('M121 90 H130 L121 99 H130', '#5b6bd6', 3),
  ],
  robo: () => [
    ret(60, 95, 28, 24, { rx: 3, fill: TINTA }), ret(112, 95, 28, 24, { rx: 3, fill: TINTA }),
    ret(68, 101, 12, 12, { fill: '#35e0e8' }), ret(120, 101, 12, 12, { fill: '#35e0e8' }),
    ret(68, 134, 64, 18, { rx: 3, fill: TINTA }),
    ...[78, 90, 102, 114].map((x) => ret(x, 137, 8, 12, { fill: '#35e0e8' })),
  ],
  estrelas: () => [
    estrela(75, 106, 18, { fill: '#ffc527', stroke: TINTA, 'stroke-width': 3 }),
    estrela(125, 106, 18, { fill: '#ffc527', stroke: TINTA, 'stroke-width': 3 }),
    caminho('M74 134 H126 Q122 156 100 156 Q78 156 74 134 Z', { fill: TINTA }),
  ],
  lingua: () => [
    olhos(),
    caminho('M90 140 V150 Q90 163 102 163 Q114 163 114 150 V140 Z', { fill: '#ff6b81', stroke: TINTA, 'stroke-width': 3 }),
    traco('M74 134 Q100 150 126 134'),
  ],
};

// ---------- chapéus (apoiados no topo do monitor, y = 64) ----------

const CONTORNO = { stroke: TINTA, 'stroke-width': 3, 'stroke-linejoin': 'round' };

const CHAPEUS = {
  nenhum: () => [],
  bone: () => [
    caminho('M62 64 Q64 24 102 24 Q140 24 140 64 Z', { fill: '#e5484d', ...CONTORNO }),
    caminho('M134 52 Q178 48 184 66 Q160 70 130 66 Z', { fill: '#b92d33', ...CONTORNO }),
    circulo(101, 25, 5, { fill: '#b92d33', ...CONTORNO }),
  ],
  cartola: () => [
    ret(68, 6, 64, 56, { rx: 4, fill: '#20222e', ...CONTORNO }),
    ret(68, 44, 64, 12, { fill: '#e5484d' }),
    ret(46, 58, 108, 11, { rx: 5, fill: '#20222e', ...CONTORNO }),
  ],
  festa: () => [
    caminho('M100 4 L132 64 H68 Z', { fill: '#e93d82', ...CONTORNO }),
    circulo(94, 36, 5, { fill: '#ffe24a' }), circulo(110, 52, 5, { fill: '#35e0e8' }),
    circulo(86, 55, 4, { fill: '#ffffff' }), circulo(100, 8, 9, { fill: '#ffe24a', ...CONTORNO }),
  ],
  coroa: () => [
    caminho('M60 66 L54 18 L79 40 L100 10 L121 40 L146 18 L140 66 Z', { fill: '#ffc527', ...CONTORNO }),
    circulo(54, 18, 6, { fill: '#e5484d', ...CONTORNO }), circulo(100, 10, 6, { fill: '#3d8bfd', ...CONTORNO }),
    circulo(146, 18, 6, { fill: '#30a46c', ...CONTORNO }), circulo(100, 52, 7, { fill: '#e5484d' }),
  ],
  capacete: () => [
    caminho('M48 66 Q50 14 100 14 Q150 14 152 66 Z', { fill: '#f5a524', ...CONTORNO }),
    caminho('M90 15 H110 L113 62 H87 Z', { fill: '#ffffff' }),
    ret(40, 60, 120, 10, { rx: 5, fill: '#c97f0b', ...CONTORNO }),
  ],
  bruxo: () => [
    caminho('M70 62 Q92 40 100 6 Q104 -2 140 14 Q116 16 118 26 Q122 44 132 62 Z', { fill: '#5a2ea6', ...CONTORNO }),
    estrela(100, 38, 9, { fill: '#ffe24a' }), estrela(114, 52, 5, { fill: '#ffe24a' }),
    elipse(101, 64, 66, 9, { fill: '#46228a', ...CONTORNO }),
  ],
  gorro: () => [
    caminho('M58 62 Q60 20 100 20 Q140 20 142 62 Z', { fill: '#12a594', ...CONTORNO }),
    ret(54, 52, 92, 17, { rx: 8, fill: '#0b7d70', ...CONTORNO }),
    circulo(100, 17, 12, { fill: '#ffffff', ...CONTORNO }),
  ],
  chef: () => [
    circulo(75, 30, 21, { fill: '#ffffff', ...CONTORNO }), circulo(125, 30, 21, { fill: '#ffffff', ...CONTORNO }),
    circulo(100, 22, 23, { fill: '#ffffff', ...CONTORNO }),
    ret(70, 34, 60, 34, { rx: 3, fill: '#ffffff', ...CONTORNO }),
    traco('M85 48 V62', '#c7cad9', 3), traco('M100 48 V62', '#c7cad9', 3), traco('M115 48 V62', '#c7cad9', 3),
  ],
};

// ---------- camiseta (recortada no tronco, centro 100,218, raio 30) ----------

const faixas = (cores, inicio, altura) => cores.map((fill, i) => ret(66, inicio + i * altura, 68, altura, { fill }));

const CAMISAS = {
  vermelha: { base: '#d93a40' },
  branca: { base: '#f4f5fa' },
  preta: { base: '#262837' },
  verde: { base: '#2c9a63' },
  listras: { base: '#ffffff', estampa: () => [0, 1, 2].map((i) => ret(66, 210 + i * 14, 68, 7, { fill: '#2457c5' })) },
  estrela: { base: '#262837', estampa: () => [estrela(100, 226, 17, { fill: '#ffd23f' })] },
  numero: {
    base: '#f4f5fa',
    estampa: () => [
      traco('M85 218 L91 213 V240', '#c62a30', 6),
      elipse(110, 226.5, 8, 13, { fill: 'none', stroke: '#c62a30', 'stroke-width': 6 }),
    ],
  },
  raio: { base: '#33305c', estampa: () => [caminho('M105 207 L87 231 H98 L94 247 L114 221 H102 Z', { fill: '#ffe24a' })] },
  coracao: { base: '#ffffff', estampa: () => [coracao(100, 227, 13, '#e5254a')] },
  xadrez: {
    base: '#c8343a',
    estampa: () => [
      ...[76, 96, 116].map((x) => ret(x, 195, 9, 60, { fill: '#1c2340', opacity: 0.55 })),
      ...[212, 232].map((y) => ret(66, y, 68, 9, { fill: '#1c2340', opacity: 0.55 })),
    ],
  },
  bolinhas: {
    base: '#8e4ec6',
    estampa: () => [[84, 212], [104, 210], [122, 216], [92, 228], [112, 229], [82, 240], [102, 243], [120, 238]]
      .map(([x, y]) => circulo(x, y, 5, { fill: '#ffffff' })),
  },
  arcoiris: {
    base: '#e5484d',
    estampa: () => faixas(['#e5484d', '#f76b15', '#f2d024', '#30a46c', '#3d8bfd', '#8e4ec6'], 204, 7.5),
  },
};

// ---------- luvas ----------

const LUVAS = {
  brancas: '#ffffff', vermelhas: '#d92d33', pretas: '#262837', douradas: '#ffc527',
  boxe: '#d92d33', listradas: '#2c9a63',
};

function mao(lado, config, corMao) {
  const x = 100 + lado * 49;
  const luva = LUVAS[config.luvas];
  if (config.luvas === 'boxe') {
    return g({},
      elipse(x + lado * 2, 268, 17, 19, { fill: luva, ...CONTORNO }),
      circulo(x - lado * 13, 264, 7, { fill: luva, ...CONTORNO }),
      ret(x - 10, 245, 20, 8, { rx: 3, fill: '#ffffff', ...CONTORNO }));
  }
  const fill = luva ?? corMao;
  const contorno = luva ? CONTORNO : {};
  return g({},
    circulo(x - lado * 9, 262, 6, { fill, ...contorno }),
    elipse(x, 267, 11.5, 13, { fill, ...contorno }),
    luva && ret(x - 10, 249, 20, 9, { rx: 3, fill, ...CONTORNO }),
    config.luvas === 'listradas' && traco(`M${x - 9} 264 H${x + 9} M${x - 8} 273 H${x + 8}`, '#ffffff', 3.5));
}

/** Árvore SVG do boneco para uma configuração. */
export function desenharBoneco(configuracao) {
  const config = validarBoneco(configuracao) ?? PADRAO;
  const id = `bn${++serie}`;
  const { cor } = config;
  const claro = misturar(cor, '#ffffff', 0.45);
  const escuro = misturar(cor, '#000000', 0.28);
  const corpo = `url(#${id}c)`;
  const camisa = CAMISAS[config.camisa];

  const perna = (lado) => {
    const x = (v) => 100 + lado * v;
    return g({},
      caminho(`M${x(4)} 236 C${x(6)} 262 ${x(14)} 288 ${x(22)} 310 L${x(42)} 304 `
        + `C${x(30)} 280 ${x(24)} 258 ${x(22)} 230 Z`, { fill: corpo }),
      elipse(x(36), 311, 17, 28, { fill: corpo, transform: `rotate(${lado * -58} ${x(36)} 311)` }));
  };
  const braco = (lado) => {
    const x = (v) => 100 + lado * v;
    return g({},
      traco(`M${x(22)} 206 C${x(42)} 214 ${x(50)} 232 ${x(49)} 258`, cor, 12),
      camisa && traco(`M${x(22)} 206 C${x(30)} 209 ${x(36)} 214 ${x(40)} 220`, camisa.base, 17),
      mao(lado, config, corpo));
  };

  return el('svg', { viewBox: '0 -8 200 360', class: 'boneco', 'aria-hidden': 'true' },
    el('defs', {},
      gradiente(`${id}c`, claro, escuro),
      gradiente(`${id}m`, misturar(cor, '#ffffff', 0.62), misturar(cor, '#ffffff', 0.08)),
      el('linearGradient', { id: `${id}t`, x1: 0, y1: 0, x2: 0, y2: 1 },
        el('stop', { offset: '0%', 'stop-color': '#dfe5f2' }),
        el('stop', { offset: '55%', 'stop-color': '#ffffff' }),
        el('stop', { offset: '100%', 'stop-color': '#e9edf7' })),
      el('clipPath', { id: `${id}r` }, circulo(100, 218, 30.5))),
    ret(91, 180, 18, 30, { rx: 7, fill: escuro }),
    // O corpo desce um pouco para o pescoço aparecer.
    g({ transform: 'translate(0 12)' },
      elipse(100, 328, 68, 9, { fill: '#000000', opacity: 0.16 }),
      perna(-1), perna(1),
      braco(-1), braco(1),
      circulo(100, 218, 30, { fill: corpo }),
      camisa && g({ 'clip-path': `url(#${id}r)` },
        ret(66, 202, 68, 52, { fill: camisa.base }),
        ...(camisa.estampa?.() ?? []),
        elipse(100, 190, 15, 7, { fill: escuro }))),
    caminho('M30 62 H170 Q185 62 184 77 L178 172 Q177 187 162 187 H38 Q23 187 22 172 L16 77 Q15 62 30 62 Z',
      { fill: `url(#${id}m)`, stroke: escuro, 'stroke-width': 3 }),
    caminho('M37 74 H163 Q172 74 171 83 L167 156 Q166 165 157 165 H43 Q34 165 33 156 L29 83 Q28 74 37 74 Z',
      { fill: `url(#${id}t)`, stroke: escuro, 'stroke-width': 2.5 }),
    ...ROSTOS[config.rosto](),
    circulo(158, 176, 7, { fill: escuro }), circulo(158, 176, 3.5, { fill: claro }),
    circulo(139, 176, 3.2, { fill: '#5cffd0', stroke: escuro, 'stroke-width': 1 }),
    ...CHAPEUS[config.chapeu]());
}

/** Converte a árvore em elementos SVG (sem interpretar HTML). */
export function criarBoneco(configuracao, documento = document) {
  const montar = ([etiqueta, atributos, ...filhos]) => {
    const no = documento.createElementNS('http://www.w3.org/2000/svg', etiqueta);
    for (const [nome, valor] of Object.entries(atributos)) no.setAttribute(nome, valor);
    no.append(...filhos.map(montar));
    return no;
  };
  return montar(desenharBoneco(configuracao));
}
