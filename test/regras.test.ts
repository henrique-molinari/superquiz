import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escolherPoder, motivoAlvoInvalido, novoCompetidor, ranking, registrarResposta, usarFlecha,
  type Competidor,
} from '../src/regras.ts';

const TOTAL = 20;
const jogador = (id: string, ordem = 1, extra: Partial<Competidor> = {}): Competidor =>
  ({ ...novoCompetidor(id, ordem), ...extra });
const acertar = (c: Competidor, vezes: number) => {
  for (let i = 0; i < vezes; i++) registrarResposta(c, true, 100, TOTAL);
};

test('cada acerto vale 100 pontos e o tempo é somado', () => {
  const c = jogador('a');
  registrarResposta(c, true, 1200, TOTAL);
  registrarResposta(c, false, 800, TOTAL);
  assert.equal(c.pontos, 100);
  assert.equal(c.tempoMs, 2000);
  assert.equal(c.respondidas, 2);
});

test('poder a cada 3 acertos seguidos; erro zera a sequência', () => {
  const c = jogador('a');
  acertar(c, 2);
  registrarResposta(c, false, 1, TOTAL);
  assert.equal(c.sequencia, 0);
  acertar(c, 2);
  assert.equal(c.poderPendente, false);
  acertar(c, 1);
  assert.equal(c.poderPendente, true);
});

test('escolher ou recusar zera a sequência; o próximo poder vem com mais 3', () => {
  const c = jogador('a');
  for (const poder of ['nenhum', 'escudo', 'flecha'] as const) {
    acertar(c, 3);
    assert.equal(escolherPoder(c, poder), true);
    assert.equal(c.sequencia, 0);
    assert.equal(c.poderPendente, false);
  }
  assert.equal(escolherPoder(c, 'escudo'), false, 'sem poder pendente');
});

test('escudo protege durante as 2 próximas perguntas respondidas', () => {
  const alvo = jogador('b', 2);
  acertar(alvo, 3);
  escolherPoder(alvo, 'escudo');
  const atacante = jogador('a', 1, { temFlecha: true });
  assert.equal(motivoAlvoInvalido(atacante, alvo, TOTAL), 'escudo');
  registrarResposta(alvo, false, 1, TOTAL);
  assert.equal(motivoAlvoInvalido(atacante, alvo, TOTAL), 'escudo');
  registrarResposta(alvo, false, 1, TOTAL);
  assert.equal(alvo.escudo, 0);
  assert.equal(motivoAlvoInvalido(atacante, alvo, TOTAL), null);
});

test('pegar escudo com um ativo renova para 2 rodadas', () => {
  const c = jogador('a', 1, { escudo: 1, poderPendente: true });
  escolherPoder(c, 'escudo');
  assert.equal(c.escudo, 2);
});

test('só uma flecha na mão', () => {
  const c = jogador('a', 1, { temFlecha: true, poderPendente: true });
  assert.equal(escolherPoder(c, 'flecha'), false);
  assert.equal(c.poderPendente, true, 'a escolha continua aberta');
});

test('flecha é de uso único e tira 100 pontos', () => {
  const a = jogador('a', 1, { temFlecha: true });
  const b = jogador('b', 2, { pontos: 300 });
  assert.deepEqual(usarFlecha(a, b, TOTAL), { ok: true });
  assert.equal(b.pontos, 200);
  assert.equal(a.temFlecha, false);
  assert.deepEqual(usarFlecha(a, b, TOTAL), { ok: false, motivo: 'sem-flecha' });
  assert.equal(b.pontos, 200);
});

test('alvos inválidos não gastam a flecha', () => {
  const a = jogador('a', 1, { temFlecha: true, pontos: 500 });
  const casos: [Competidor, string][] = [
    [a, 'proprio'],
    [jogador('b', 2, { pontos: 500, escudo: 1 }), 'escudo'],
    [jogador('c', 3, { pontos: 0 }), 'pontos'],
    [jogador('d', 4, { pontos: 500, respondidas: TOTAL }), 'terminou'],
  ];
  for (const [alvo, motivo] of casos) {
    const antes = alvo.pontos;
    assert.deepEqual(usarFlecha(a, alvo, TOTAL), { ok: false, motivo });
    assert.equal(alvo.pontos, antes);
    assert.equal(a.temFlecha, true);
  }
});

test('a pontuação nunca fica abaixo de zero', () => {
  const a = jogador('a', 1, { temFlecha: true });
  const b = jogador('b', 2, { pontos: 100 });
  usarFlecha(a, b, TOTAL);
  assert.equal(b.pontos, 0);
});

test('quem termina perde a flecha e não recebe escolha de poder', () => {
  const c = jogador('a', 1, { temFlecha: true });
  for (let i = 0; i < 3; i++) registrarResposta(c, true, 1, 3);
  assert.equal(c.poderPendente, false);
  assert.equal(c.temFlecha, false);
});

test('ranking: pontos, depois menor tempo, depois ordem de chegada', () => {
  const lista = [
    jogador('lento', 1, { pontos: 300, tempoMs: 9000 }),
    jogador('segundo-a-chegar', 3, { pontos: 300, tempoMs: 5000 }),
    jogador('primeiro-a-chegar', 2, { pontos: 300, tempoMs: 5000 }),
    jogador('lider', 4, { pontos: 400, tempoMs: 99999 }),
  ];
  assert.deepEqual(ranking(lista).map((c) => c.id),
    ['lider', 'primeiro-a-chegar', 'segundo-a-chegar', 'lento']);
});
