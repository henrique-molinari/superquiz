// Opções de personalização. Usado pelo navegador e pelo servidor (validação).

export const CORES = [
  '#3d8bfd', '#e5484d', '#30a46c', '#f5a524', '#8e4ec6', '#f76b15',
  '#e93d82', '#12a594', '#f2d024', '#6e56cf', '#8d8d99', '#8b5a3c',
];

export const CHAPEUS = {
  nenhum: 'Sem chapéu', bone: 'Boné', cartola: 'Cartola', festa: 'De festa', coroa: 'Coroa',
  capacete: 'Capacete', bruxo: 'Bruxo', gorro: 'Gorro', chef: 'Chef',
};

export const LUVAS = {
  nenhuma: 'Sem luvas', brancas: 'Brancas', vermelhas: 'Vermelhas', pretas: 'Pretas',
  douradas: 'Douradas', boxe: 'Boxe', listradas: 'Listradas',
};

export const ROSTOS = {
  feliz: 'Feliz', rindo: 'Rindo', piscando: 'Piscando', surpreso: 'Surpreso', bravo: 'Bravo',
  apaixonado: 'Apaixonado', oculos: 'Óculos escuros', sonolento: 'Sonolento', robo: 'Robô',
  estrelas: 'Olhos de estrela', lingua: 'Língua de fora',
};

export const CAMISAS = {
  nenhuma: 'Sem camiseta', vermelha: 'Vermelha', branca: 'Branca', preta: 'Preta', verde: 'Verde',
  listras: 'Listras', estrela: 'Estrela', numero: 'Número 10', raio: 'Raio', coracao: 'Coração',
  xadrez: 'Xadrez', bolinhas: 'Bolinhas', arcoiris: 'Arco-íris',
};

const PARTES = { chapeu: CHAPEUS, luvas: LUVAS, rosto: ROSTOS, camisa: CAMISAS };

/** Devolve uma configuração limpa, ou null se algo for inválido. */
export function validarBoneco(valor) {
  if (!valor || typeof valor !== 'object') return null;
  if (typeof valor.cor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(valor.cor)) return null;
  const limpo = { cor: valor.cor.toLowerCase() };
  for (const [parte, opcoes] of Object.entries(PARTES)) {
    if (typeof valor[parte] !== 'string' || !Object.hasOwn(opcoes, valor[parte])) return null;
    limpo[parte] = valor[parte];
  }
  return limpo;
}

export function sortearBoneco(aleatorio = Math.random) {
  const um = (lista) => lista[Math.floor(aleatorio() * lista.length)];
  const boneco = { cor: um(CORES) };
  for (const [parte, opcoes] of Object.entries(PARTES)) boneco[parte] = um(Object.keys(opcoes));
  return boneco;
}
