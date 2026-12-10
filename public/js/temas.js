// Paletas da sessão. Usado pelo navegador e pelo servidor (validação).

export const TEMA_PADRAO = 'noite';

/** [nome, matiz, saturação]; "noite" é o visual original, escuro. */
export const TEMAS = {
  noite: ['Original (escuro)'],
  rosa: ['Rosa', 340, 80],
  cereja: ['Vermelho', 358, 80],
  coral: ['Coral', 12, 85],
  pessego: ['Pêssego', 26, 90],
  laranja: ['Laranja', 36, 92],
  amarelo: ['Amarelo', 52, 90],
  lima: ['Lima', 78, 65],
  verde: ['Verde', 125, 50],
  menta: ['Menta', 155, 55],
  turquesa: ['Turquesa', 178, 55],
  ceu: ['Azul-céu', 199, 75],
  azul: ['Azul', 218, 80],
  lavanda: ['Lavanda', 244, 70],
  roxo: ['Roxo', 268, 70],
  lilas: ['Lilás', 290, 60],
  magenta: ['Magenta', 318, 70],
  areia: ['Areia', 36, 40],
  cinza: ['Cinza', 225, 14],
};

export const temaValido = (id) => typeof id === 'string' && Object.hasOwn(TEMAS, id);

function hsl(h, s, l) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const canal = (n) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${canal(0)}${canal(8)}${canal(4)}`;
}

export function contraste(a, b) {
  const luz = (cor) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(cor.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [claro, escuro] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

/** Variáveis CSS do tema, ou null para o original (que está na folha de estilo). */
export function coresDoTema(id) {
  if (!temaValido(id) || id === TEMA_PADRAO) return null;
  const [, h, s] = TEMAS[id];
  const suave = hsl(h, s, 92);
  // Escurece o destaque até o texto branco (e o próprio destaque sobre o fundo) ficarem legíveis.
  let luz = 46;
  while (contraste(hsl(h, s * 0.7, luz), '#ffffff') < 4.5 || contraste(hsl(h, s * 0.7, luz), suave) < 3.5) luz -= 1;
  return {
    '--fundo': hsl(h, s, 86),
    '--fundo2': hsl(h, s, 94),
    '--sobre-fundo': hsl(h, 35, 17),
    '--realce': hsl(h, s * 0.8, 26),
    '--acento': hsl(h, s * 0.7, luz),
    '--acento-escuro': hsl(h, s * 0.7, luz - 10),
    '--suave-fundo': suave,
    '--suave-borda': hsl(h, s * 0.6, 78),
  };
}

const VARIAVEIS = Object.keys(coresDoTema('rosa'));

export function aplicarTema(id, raiz = document.documentElement) {
  const cores = coresDoTema(id);
  for (const nome of VARIAVEIS) {
    if (cores) raiz.style.setProperty(nome, cores[nome]);
    else raiz.style.removeProperty(nome);
  }
}
