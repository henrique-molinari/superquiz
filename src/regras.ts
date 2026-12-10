// Regras do jogo: funções puras, sem rede e sem relógio.

export const PONTOS_ACERTO = 100;
export const PONTOS_FLECHA = 100;
export const ACERTOS_PARA_PODER = 3;
export const RODADAS_ESCUDO = 2;

export type Poder = 'escudo' | 'flecha' | 'nenhum';

export interface Competidor {
  id: string;
  /** Ordem de entrada na sessão; último critério de desempate. */
  ordemChegada: number;
  pontos: number;
  tempoMs: number;
  sequencia: number;
  /** Perguntas que ainda serão respondidas sob proteção. */
  escudo: number;
  temFlecha: boolean;
  poderPendente: boolean;
  respondidas: number;
}

export function novoCompetidor(id: string, ordemChegada: number): Competidor {
  return {
    id, ordemChegada, pontos: 0, tempoMs: 0, sequencia: 0,
    escudo: 0, temFlecha: false, poderPendente: false, respondidas: 0,
  };
}

export function terminou(c: Competidor, totalPerguntas: number): boolean {
  return c.respondidas >= totalPerguntas;
}

/** Contabiliza uma resposta. Altera o competidor. */
export function registrarResposta(c: Competidor, acertou: boolean, tempoMs: number, totalPerguntas: number): void {
  c.respondidas += 1;
  c.tempoMs += Math.max(0, Math.round(tempoMs));
  if (c.escudo > 0) c.escudo -= 1;
  if (acertou) {
    c.pontos += PONTOS_ACERTO;
    c.sequencia += 1;
  } else {
    c.sequencia = 0;
  }
  if (terminou(c, totalPerguntas)) {
    // Quem terminou não escolhe poder, não atira e não precisa de escudo.
    c.poderPendente = false;
    c.temFlecha = false;
    c.escudo = 0;
  } else if (c.sequencia >= ACERTOS_PARA_PODER) {
    c.poderPendente = true;
  }
}

export function escolherPoder(c: Competidor, poder: Poder): boolean {
  if (!c.poderPendente) return false;
  if (poder === 'flecha') {
    if (c.temFlecha) return false;
    c.temFlecha = true;
  } else if (poder === 'escudo') {
    c.escudo = RODADAS_ESCUDO;
  } else if (poder !== 'nenhum') {
    return false;
  }
  c.poderPendente = false;
  c.sequencia = 0;
  return true;
}

export type MotivoAlvo = 'proprio' | 'terminou' | 'escudo' | 'pontos';

/** Por que `alvo` não pode ser atingido agora, ou null se pode. */
export function motivoAlvoInvalido(atacante: Competidor, alvo: Competidor, totalPerguntas: number): MotivoAlvo | null {
  if (alvo.id === atacante.id) return 'proprio';
  if (terminou(alvo, totalPerguntas)) return 'terminou';
  if (alvo.escudo > 0) return 'escudo';
  if (alvo.pontos < PONTOS_FLECHA) return 'pontos';
  return null;
}

export type ResultadoFlecha =
  | { ok: true }
  | { ok: false; motivo: MotivoAlvo | 'sem-flecha' };

/** Dispara a flecha. Em caso de falha ela não é gasta. */
export function usarFlecha(atacante: Competidor, alvo: Competidor, totalPerguntas: number): ResultadoFlecha {
  if (!atacante.temFlecha) return { ok: false, motivo: 'sem-flecha' };
  const motivo = motivoAlvoInvalido(atacante, alvo, totalPerguntas);
  if (motivo) return { ok: false, motivo };
  alvo.pontos = Math.max(0, alvo.pontos - PONTOS_FLECHA);
  atacante.temFlecha = false;
  return { ok: true };
}

export function compararRanking(a: Competidor, b: Competidor): number {
  return b.pontos - a.pontos || a.tempoMs - b.tempoMs || a.ordemChegada - b.ordemChegada;
}

export function ranking<T extends Competidor>(competidores: readonly T[]): T[] {
  return [...competidores].sort(compararRanking);
}
