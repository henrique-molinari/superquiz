// Validação das imagens e posição de cada uma entre as perguntas.

import { randomBytes } from 'node:crypto';

export const LIMITE_IMAGENS = { quantidade: 30, bytes: 3 * 1024 * 1024 };

export interface Imagem {
  /** Nome gerado pelo servidor; o nome enviado nunca é usado em caminho. */
  arquivo: string;
  tipo: string;
  dados: Buffer;
  /** Número da pergunta indicado pelo prefixo do nome original, se houver. */
  prefixo: number | null;
}

/** Tipo real da imagem, pelos bytes iniciais. SVG e outros formatos devolvem null. */
export function detectarTipo(d: Buffer): { tipo: string; ext: string } | null {
  const ascii = (inicio: number, fim: number) => d.toString('latin1', inicio, fim);
  if (d.length >= 8 && d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { tipo: 'image/png', ext: 'png' };
  }
  if (d.length >= 3 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return { tipo: 'image/jpeg', ext: 'jpg' };
  if (d.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return { tipo: 'image/gif', ext: 'gif' };
  if (d.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { tipo: 'image/webp', ext: 'webp' };
  return null;
}

export function criarImagem(nomeOriginal: string, dados: Buffer): Imagem | null {
  const real = detectarTipo(dados);
  if (!real) return null;
  const prefixo = /^(\d{1,3})(?!\d)/.exec(nomeOriginal);
  return {
    arquivo: `${randomBytes(12).toString('hex')}.${real.ext}`,
    tipo: real.tipo,
    dados,
    prefixo: prefixo ? Number(prefixo[1]) : null,
  };
}

/**
 * Posição de cada imagem: "depois da pergunta N" (0 = antes da primeira).
 * Com prefixo, vale o prefixo (limitado ao total). Sem prefixo, distribui por igual.
 */
export function posicionarImagens(imagens: readonly Pick<Imagem, 'prefixo'>[], totalPerguntas: number): number[] {
  const semPrefixo = imagens.filter((i) => i.prefixo === null).length;
  let k = 0;
  return imagens.map(({ prefixo }) => {
    if (prefixo !== null) return Math.min(prefixo, totalPerguntas);
    k += 1;
    const ideal = Math.round((k * totalPerguntas) / (semPrefixo + 1));
    return Math.max(1, Math.min(ideal, totalPerguntas - 1));
  });
}
