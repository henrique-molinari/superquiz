import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerPlanilha, type ResultadoPlanilha } from '../src/planilha.ts';
import { gerarCsv, gerarXlsx, LINHAS_EXEMPLO } from '../src/modelos.ts';
import { lerPlanilhaIsolada } from '../src/planilha-isolada.ts';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const CABECALHO = ['PERGUNTA', 'OPCAO', 'TEXTO', 'RESPOSTA'];
const bloco = (texto = 'Pergunta?', certas = [1], opcoes = 4): string[][] =>
  Array.from({ length: opcoes }, (_, i) =>
    [i === 0 ? texto : '', 'ABCD'[i], `op ${i}`, certas.includes(i) ? 'CERTA' : 'ERRADA']);
const csv = (linhas: string[][], sep = ';') => gerarCsv([CABECALHO, ...linhas], sep);

function esperarErro(r: ResultadoPlanilha, linha: number, coluna: string, trecho: RegExp) {
  assert.equal(r.ok, false);
  if (r.ok) return;
  const achou = r.erros.find((e) => e.linha === linha && e.coluna === coluna && trecho.test(e.mensagem));
  assert.ok(achou, `erro esperado não veio: ${JSON.stringify(r.erros)}`);
}

for (const nome of ['modelo_perguntas.csv', 'modelo_perguntas.xlsx']) {
  test(`${nome} distribuído é válido, com 3 perguntas`, async () => {
    const r = await lerPlanilha(readFileSync(new URL(`../../web/modelos/${nome}`, import.meta.url)));
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.perguntas.length, 3);
    assert.equal(r.perguntas[0].certa, 'B');
    assert.equal(r.perguntas[0].opcoes.B, 'Brasília');
  });
}

for (const sep of [';', ',']) {
  test(`CSV válido com separador "${sep}", com e sem BOM`, async () => {
    const comBom = csv(bloco('Um, dois; "três"?'), sep);
    for (const dados of [comBom, comBom.subarray(3)]) {
      const r = await lerPlanilha(dados);
      assert.ok(r.ok, JSON.stringify(r));
      assert.equal(r.perguntas[0].texto, 'Um, dois; "três"?');
    }
  });
}

test('ignora maiúsculas e espaços nas pontas', async () => {
  const linhas = [['pergunta', ' Opção ', 'texto', 'Resposta'], ...bloco().map(([p, o, t, resp]) =>
    [p && `  ${p}  `, ` ${o.toLowerCase()} `, ` ${t} `, ` ${resp.toLowerCase()} `])];
  const r = await lerPlanilha(gerarCsv(linhas));
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.perguntas[0].texto, 'Pergunta?');
  assert.equal(r.perguntas[0].opcoes.A, 'op 0');
});

test('nenhuma opção CERTA', async () => {
  esperarErro(await lerPlanilha(csv(bloco('x', []))), 2, 'RESPOSTA', /0 opções CERTA/);
});

test('duas opções CERTA', async () => {
  esperarErro(await lerPlanilha(csv(bloco('x', [0, 1]))), 2, 'RESPOSTA', /2 opções CERTA/);
});

test('pergunta com 3 opções, com linha certa mesmo depois de linha em branco', async () => {
  const dados = csv([...bloco(), ['', '', '', ''], ...bloco('segunda', [0], 3)]);
  esperarErro(await lerPlanilha(dados), 7, 'OPCAO', /3 opção/);
});

test('xlsx mantém o número da linha com linha em branco no meio', async () => {
  const dados = gerarXlsx([CABECALHO, ...bloco(), [], ...bloco('segunda', [0], 3)]);
  esperarErro(await lerPlanilha(dados), 7, 'OPCAO', /3 opção/);
});

test('planilha vazia', async () => {
  for (const dados of [Buffer.alloc(0), Buffer.from('\r\n\r\n'), gerarXlsx([])]) {
    esperarErro(await lerPlanilha(dados), 0, '', /vazia/);
  }
  esperarErro(await lerPlanilha(csv([])), 2, 'PERGUNTA', /Nenhuma pergunta/);
});

test('200 perguntas passam, 201 não', async () => {
  const muitas = (n: number) => csv(Array.from({ length: n }, (_, i) => bloco(`P${i}`)).flat());
  const ok = await lerPlanilha(muitas(200));
  assert.ok(ok.ok);
  esperarErro(await lerPlanilha(muitas(201)), 2 + 200 * 4, 'PERGUNTA', /máximo é 200/);
});

test('texto longo demais', async () => {
  esperarErro(await lerPlanilha(csv(bloco('p'.repeat(301)))), 2, 'PERGUNTA', /300/);
  const linhas = bloco();
  linhas[2][2] = 'o'.repeat(121);
  esperarErro(await lerPlanilha(csv(linhas)), 4, 'TEXTO', /120/);
  const limite = bloco('p'.repeat(300));
  limite[0][2] = 'o'.repeat(120);
  assert.ok((await lerPlanilha(csv(limite))).ok);
});

test('texto com cara de fórmula é só texto', async () => {
  const formula = '=HYPERLINK("http://exemplo.invalid","clique")';
  const linhas = bloco(formula);
  linhas[1][2] = '=1+1';
  for (const dados of [csv(linhas), gerarXlsx([CABECALHO, ...linhas])]) {
    const r = await lerPlanilha(dados);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.perguntas[0].texto, formula);
    assert.equal(r.perguntas[0].opcoes.B, '=1+1');
  }
});

test('cabeçalho sem coluna obrigatória', async () => {
  esperarErro(await lerPlanilha(Buffer.from('PERGUNTA;OPCAO;TEXTO\r\nx;A;y\r\n')), 1, 'RESPOSTA', /não encontrada/);
});

test('CSV fora de UTF-8 é recusado com orientação', async () => {
  esperarErro(await lerPlanilha(Buffer.from('PERGUNTA;OPÇÃO\r\n', 'latin1')), 0, '', /UTF-8/);
});

test('arquivo que não é planilha', async () => {
  esperarErro(await lerPlanilha(Buffer.from('PK\x03\x04lixo')), 0, '', /Não foi possível ler/);
  esperarErro(await lerPlanilha(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00])), 0, '', /UTF-8|não é uma planilha/);
});

test('letras repetidas ou inválidas', async () => {
  const linhas = bloco();
  linhas[1][1] = 'A';
  linhas[2][1] = 'E';
  const r = await lerPlanilha(csv(linhas));
  esperarErro(r, 3, 'OPCAO', /repetida/);
  esperarErro(r, 4, 'OPCAO', /A, B, C ou D/);
  assert.equal(LINHAS_EXEMPLO.length, 13);
});

test('leitura isolada devolve o mesmo resultado', async () => {
  const dados = gerarXlsx(LINHAS_EXEMPLO);
  assert.deepEqual(await lerPlanilhaIsolada(dados), await lerPlanilha(dados));
});

test('planilha que estouraria a memória é recusada sem derrubar o processo', async () => {
  const partes = unzipSync(gerarXlsx([CABECALHO]));
  const folha = 'xl/worksheets/sheet1.xml';
  partes[folha] = strToU8(strFromU8(partes[folha]).replace('</sheetData>',
    '<row r="1048576"><c r="XFD1048576" t="inlineStr"><is><t>x</t></is></c></row></sheetData>'));
  const dados = Buffer.from(zipSync(partes));
  assert.ok(dados.length < 4000);
  esperarErro(await lerPlanilhaIsolada(dados), 0, '', /grande ou complexa/);
});

test('CSV com milhares de aspas não trava o leitor', async () => {
  const inicio = performance.now();
  const cabecalho = CABECALHO.join(';') + String.fromCharCode(10);
  await lerPlanilha(Buffer.from(cabecalho + 'a' + '"'.repeat(1024 * 1000)));
  assert.ok(performance.now() - inicio < 2000);
});
