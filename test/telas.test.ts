import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { contraste, coresDoTema, TEMA_PADRAO, TEMAS } from '../public/js/temas.js';
import { desenharBoneco } from '../public/js/boneco.js';
import {
  CAMISAS, CHAPEUS, CORES, LUVAS, ROSTOS, sortearBoneco, validarBoneco,
} from '../public/js/boneco-opcoes.js';

test('toda paleta pastel é legível', () => {
  const ids = Object.keys(TEMAS).filter((id) => id !== TEMA_PADRAO);
  assert.ok(ids.length >= 16);
  assert.equal(coresDoTema(TEMA_PADRAO), null);
  for (const id of ids) {
    const c = coresDoTema(id)!;
    for (const fundo of [c['--fundo'], c['--fundo2']]) {
      assert.ok(contraste(c['--sobre-fundo'], fundo) >= 7, `${id}: texto sobre o fundo`);
      assert.ok(contraste(c['--realce'], fundo) >= 4.5, `${id}: pontos no pódio`);
    }
    assert.ok(contraste('#ffffff', c['--acento']) >= 4.5, `${id}: texto do botão`);
  }
});

test('personalização atende aos mínimos', () => {
  assert.equal(CORES.length, 12);
  assert.ok(Object.keys(CHAPEUS).length >= 7, 'nenhum + 6 chapéus');
  assert.ok(Object.keys(LUVAS).length >= 6, 'nenhuma + 5 luvas');
  assert.ok(Object.keys(ROSTOS).length >= 10);
  assert.ok(Object.keys(CAMISAS).filter((c) => c !== 'nenhuma').length >= 10);
});

test('cada opção produz um desenho diferente, sem texto', () => {
  const base = { cor: CORES[0], chapeu: 'nenhum', luvas: 'nenhuma', rosto: 'feliz', camisa: 'nenhuma' };
  const semIds = (config: typeof base) => JSON.stringify(desenharBoneco(config)).replace(/bn\d+/g, 'bn');
  for (const [parte, opcoes] of [['chapeu', CHAPEUS], ['luvas', LUVAS], ['rosto', ROSTOS], ['camisa', CAMISAS]] as const) {
    const desenhos = Object.keys(opcoes).map((valor) => semIds({ ...base, [parte]: valor }));
    assert.equal(new Set(desenhos).size, desenhos.length, parte);
    for (const d of desenhos) assert.doesNotMatch(d, /undefined|NaN|\["text"/);
  }
});

test('configuração sorteada é sempre válida; configuração inválida cai no padrão', () => {
  for (let i = 0; i < 200; i++) assert.ok(validarBoneco(sortearBoneco()));
  assert.equal(validarBoneco({ ...sortearBoneco(), cor: 'url(x)' }), null);
  assert.equal(validarBoneco({ ...sortearBoneco(), rosto: '__proto__' }), null);
  assert.doesNotThrow(() => desenharBoneco({ cor: '<script>' } as never));
});

test('o front não usa innerHTML nem recursos de outros domínios', () => {
  const pasta = new URL('../public/', import.meta.url);
  for (const arquivo of readdirSync(pasta, { recursive: true }) as string[]) {
    if (!/\.(js|html|css)$/.test(arquivo)) continue;
    const texto = readFileSync(new URL(arquivo.replaceAll('\\', '/'), pasta), 'utf8');
    assert.doesNotMatch(texto, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, arquivo);
    assert.doesNotMatch(texto, /(src|href)=["'](https?:)?\/\/|@import|url\(['"]?https?:/, arquivo);
  }
});
