// Leitura e validação da planilha de perguntas (.xlsx ou .csv).
// Todo conteúdo é tratado como dado: nenhuma célula é interpretada.

import { readSheet } from 'read-excel-file/node';
import { unzipSync, zipSync } from 'fflate';

export const LETRAS = ['A', 'B', 'C', 'D'] as const;
export type Letra = (typeof LETRAS)[number];

export interface Pergunta {
  texto: string;
  opcoes: Record<Letra, string>;
  certa: Letra;
}

export interface ErroPlanilha {
  /** Linha da planilha (1 = cabeçalho); 0 = arquivo inteiro. */
  linha: number;
  coluna: string;
  mensagem: string;
}

export type ResultadoPlanilha =
  | { ok: true; perguntas: Pergunta[] }
  | { ok: false; erros: ErroPlanilha[] };

export const LIMITES = {
  perguntas: 200,
  textoPergunta: 300,
  textoOpcao: 120,
  bytesDescompactados: 20 * 1024 * 1024,
  erros: 100,
};

const COLUNAS = ['PERGUNTA', 'OPCAO', 'TEXTO', 'RESPOSTA'] as const;
type Coluna = (typeof COLUNAS)[number];

const falha = (mensagem: string, linha = 0, coluna = ''): ResultadoPlanilha =>
  ({ ok: false, erros: [{ linha, coluna, mensagem }] });

export async function lerPlanilha(dados: Buffer): Promise<ResultadoPlanilha> {
  if (dados.length === 0) return falha('A planilha está vazia.');
  if (dados[0] === 0xd0 && dados[1] === 0xcf) {
    return falha('Formato .xls antigo (ou arquivo protegido por senha). Salve como .xlsx ou .csv.');
  }
  let linhas: string[][];
  try {
    if (dados[0] === 0x50 && dados[1] === 0x4b) {
      linhas = await lerXlsx(dados);
    } else {
      let texto: string;
      try {
        texto = new TextDecoder('utf-8', { fatal: true }).decode(dados);
      } catch {
        return falha('O CSV não está em UTF-8. No Excel, use "Salvar como" e escolha "CSV UTF-8".');
      }
      if (texto.includes('\0')) return falha('O arquivo não é uma planilha .xlsx nem um .csv.');
      linhas = lerCsv(texto);
    }
  } catch {
    return falha('Não foi possível ler o arquivo. Envie um .xlsx ou .csv válido.');
  }
  return validar(linhas);
}

async function lerXlsx(dados: Buffer): Promise<string[][]> {
  // Descompacta com limite e reempacota: o leitor só vê conteúdo de tamanho conhecido.
  let total = 0;
  const arquivos = unzipSync(dados, {
    filter: (arquivo) => {
      total += arquivo.originalSize;
      if (total > LIMITES.bytesDescompactados) throw new Error('arquivo grande demais');
      return true;
    },
  });
  const seguro = Buffer.from(zipSync(arquivos, { level: 0 }));
  const celulas = await readSheet(seguro);
  return celulas.map((linha) => linha.map(celulaParaTexto));
}

function celulaParaTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'VERDADEIRO' : 'FALSO';
  if (typeof valor === 'number') return String(Number(valor.toPrecision(15))).replace('.', ',');
  if (valor instanceof Date) return valor.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  return String(valor);
}

/** CSV com aspas; separador detectado pelo cabeçalho (vírgula ou ponto e vírgula). */
export function lerCsv(texto: string): string[][] {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
  const cabecalho = texto.slice(0, texto.search(/[\r\n]|$/)).replace(/"[^"]*"/g, '');
  const separador = cabecalho.split(';').length > cabecalho.split(',').length ? ';' : ',';

  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let entreAspas = false;
  // Só há espaços no campo até aqui? (testar a string a cada aspas seria quadrático)
  let campoVazio = true;
  const fecharCampo = () => {
    linha.push(campo);
    campo = '';
    campoVazio = true;
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreAspas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else entreAspas = false;
    } else if (c === '"' && campoVazio) {
      campo = '';
      campoVazio = false;
      entreAspas = true;
    } else if (c === separador) {
      fecharCampo();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fecharCampo();
      linhas.push(linha);
      linha = [];
    } else {
      campo += c;
      if (c !== ' ' && c !== '\t') campoVazio = false;
    }
  }
  if (campo !== '' || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

const normalizarTitulo = (t: string): string =>
  t.normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase();

const tamanho = (t: string): number => [...t].length;

interface Bloco {
  linha: number;
  texto: string;
  opcoes: { linha: number; letra: string; texto: string; resposta: string }[];
}

function validar(linhas: string[][]): ResultadoPlanilha {
  if (!linhas.some((l) => l.some((c) => c.trim() !== ''))) return falha('A planilha está vazia.');

  const titulos = (linhas[0] ?? []).map(normalizarTitulo);
  const indice = {} as Record<Coluna, number>;
  const erros: ErroPlanilha[] = [];
  for (const coluna of COLUNAS) {
    indice[coluna] = titulos.indexOf(coluna);
    if (indice[coluna] < 0) {
      erros.push({ linha: 1, coluna, mensagem: `Coluna ${coluna} não encontrada no cabeçalho (primeira linha).` });
    }
  }
  if (erros.length) return { ok: false, erros };

  const erro = (linha: number, coluna: Coluna, mensagem: string) => erros.push({ linha, coluna, mensagem });
  const blocos: Bloco[] = [];
  for (let i = 1; i < linhas.length; i++) {
    const numero = i + 1;
    const valor = (c: Coluna) => (linhas[i][indice[c]] ?? '').trim();
    const [pergunta, opcao, texto, resposta] = COLUNAS.map(valor);
    if (!pergunta && !opcao && !texto && !resposta) continue;
    if (pergunta) blocos.push({ linha: numero, texto: pergunta, opcoes: [] });
    const bloco = blocos.at(-1);
    if (!bloco) {
      erro(numero, 'PERGUNTA', 'A primeira opção precisa ter o texto da pergunta.');
      continue;
    }
    bloco.opcoes.push({ linha: numero, letra: opcao.toUpperCase(), texto, resposta: resposta.toUpperCase() });
  }

  if (blocos.length === 0 && erros.length === 0) erro(2, 'PERGUNTA', 'Nenhuma pergunta encontrada.');
  if (blocos.length > LIMITES.perguntas) {
    erro(blocos[LIMITES.perguntas].linha, 'PERGUNTA',
      `São ${blocos.length} perguntas; o máximo é ${LIMITES.perguntas}.`);
  }

  const perguntas: Pergunta[] = [];
  for (const bloco of blocos) {
    if (tamanho(bloco.texto) > LIMITES.textoPergunta) {
      erro(bloco.linha, 'PERGUNTA', `Pergunta com mais de ${LIMITES.textoPergunta} caracteres.`);
    }
    if (bloco.opcoes.length !== 4) {
      erro(bloco.linha, 'OPCAO', `A pergunta tem ${bloco.opcoes.length} opção(ões); precisa ter exatamente 4 (A a D).`);
    }
    const opcoes: Partial<Record<Letra, string>> = {};
    const certas: Letra[] = [];
    for (const o of bloco.opcoes) {
      const letra = LETRAS.find((l) => l === o.letra);
      if (!letra) erro(o.linha, 'OPCAO', 'A opção deve ser A, B, C ou D.');
      else if (opcoes[letra] !== undefined) erro(o.linha, 'OPCAO', `Opção ${letra} repetida na mesma pergunta.`);

      if (!o.texto) erro(o.linha, 'TEXTO', 'Texto da opção vazio.');
      else if (tamanho(o.texto) > LIMITES.textoOpcao) {
        erro(o.linha, 'TEXTO', `Opção com mais de ${LIMITES.textoOpcao} caracteres.`);
      }
      if (o.resposta !== 'CERTA' && o.resposta !== 'ERRADA') {
        erro(o.linha, 'RESPOSTA', 'Preencha com CERTA ou ERRADA.');
      }
      if (letra) {
        opcoes[letra] = o.texto;
        if (o.resposta === 'CERTA') certas.push(letra);
      }
    }
    if (bloco.opcoes.length === 4 && certas.length !== 1) {
      erro(bloco.linha, 'RESPOSTA', `A pergunta tem ${certas.length} opções CERTA; precisa ter exatamente 1.`);
    }
    perguntas.push({ texto: bloco.texto, opcoes: opcoes as Record<Letra, string>, certa: certas[0] });
  }

  if (erros.length) {
    erros.sort((a, b) => a.linha - b.linha);
    return { ok: false, erros: erros.slice(0, LIMITES.erros) };
  }
  return { ok: true, perguntas };
}
