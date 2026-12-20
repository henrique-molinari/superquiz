// Partida completa no navegador: dono (telão) e 3 jogadores (celulares), cada um em seu contexto.
// Requer o Chromium do Playwright: npx playwright install chromium

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import * as modulo from 'jsqr';
import { planilhaDe } from '../apoio.ts';

const jsQR = ((modulo as { default?: unknown }).default ?? modulo) as unknown as
  (dados: Uint8ClampedArray, largura: number, altura: number) => { data: string } | null;
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const CAPTURAS = fileURLToPath(new URL('../../../docs/capturas/', import.meta.url));
const PORTA = Number(process.env.PORTA_E2E ?? 3217);
const CERTAS = [0, 1, 2, 3, 1, 2, 0, 3];
const LETRA = ['A', 'B', 'C', 'D'];
const erros: string[] = [];

const passo = (texto: string) => console.log(`- ${texto}`);
const captura = (page: Page, nome: string) => page.screenshot({ path: `${CAPTURAS}${nome}.png` });

async function subir() {
  const processo = spawn(process.execPath, ['backend/src/main.ts'], {
    cwd: RAIZ, env: { ...process.env, PORT: String(PORTA), PUBLIC_URL: '' },
  });
  await new Promise<void>((ok, falha) => {
    processo.stdout.on('data', (d) => { if (String(d).includes('no ar')) ok(); });
    processo.stderr.on('data', (d) => process.stderr.write(d));
    processo.once('exit', () => falha(new Error('o servidor não subiu')));
  });
  return processo;
}

async function novaPagina(browser: Browser, nome: string, largura: number, altura: number) {
  const contexto = await browser.newContext({
    viewport: { width: largura, height: altura }, locale: 'pt-BR',
    isMobile: largura < 500, hasTouch: largura < 500,
  });
  const page = await contexto.newPage();
  page.on('pageerror', (e) => erros.push(`${nome}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`${nome}: ${m.text()}`); });
  return { contexto, page };
}

/** Imagem de intervalo desenhada na hora. */
async function gerarImagem(browser: Browser): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.setContent('<body style="margin:0;display:grid;place-items:center;height:100vh;'
    + 'background:linear-gradient(135deg,#ff8a3d,#e93d82,#6e56cf);color:#fff;font:900 90px sans-serif">Intervalo!</body>');
  const png = await page.screenshot();
  await page.close();
  return png;
}

async function lerQr(page: Page): Promise<string> {
  await page.locator('#qr').evaluate((img: HTMLImageElement) => img.decode());
  const pixels = await page.locator('#qr').evaluate((img: HTMLImageElement) => {
    const lado = 600;
    const tela = document.createElement('canvas');
    tela.width = tela.height = lado;
    const ctx = tela.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lado, lado);
    ctx.drawImage(img, 0, 0, lado, lado);
    return { lado, dados: Array.from(ctx.getImageData(0, 0, lado, lado).data) };
  });
  const lido = jsQR(new Uint8ClampedArray(pixels.dados), pixels.lado, pixels.lado);
  assert.ok(lido, 'QR ilegível');
  return lido.data;
}

async function responder(page: Page, numero: number, certo: boolean) {
  await page.getByText(`Pergunta ${numero} de ${CERTAS.length}`).waitFor();
  const certa = CERTAS[numero - 1];
  await page.locator(`.opcao[data-letra="${LETRA[certo ? certa : (certa + 1) % 4]}"]:not([disabled])`).click();
  await page.locator('#resultado').waitFor();
}

const textoDe = (page: Page, seletor: string) => page.locator(seletor).first().innerText();

mkdirSync(CAPTURAS, { recursive: true });
const servidor = await subir();
const browser = await chromium.launch();
try {
  const dono = await novaPagina(browser, 'dono', 1600, 900);
  const telao = dono.page;
  await telao.goto(`http://localhost:${PORTA}/host`);
  await telao.click('#criar');

  passo('planilha com erro mostra linha e coluna e não importa');
  await telao.setInputFiles('#planilha', { name: 'ruim.csv', mimeType: 'text/csv', buffer: planilhaDe([9]) });
  await telao.locator('.erros td', { hasText: 'RESPOSTA' }).first().waitFor();
  assert.equal(await telao.locator('#abrir-lobby').isDisabled(), true);

  await telao.setInputFiles('#planilha', { name: 'p.csv', mimeType: 'text/csv', buffer: planilhaDe(CERTAS) });
  await telao.getByText('8 perguntas').waitFor();
  await telao.setInputFiles('#imagens', { name: '03-festa.png', mimeType: 'image/png', buffer: await gerarImagem(browser) });
  await telao.getByText('8 perguntas, 1 imagens.').waitFor();
  await telao.click('#abrir-lobby');
  await telao.locator('#qr').waitFor();

  await telao.click('[data-tema="menta"]');
  await telao.locator('[data-tema="menta"][aria-pressed="true"]').waitFor();
  const endereco = await lerQr(telao);
  assert.equal(endereco, await textoDe(telao, '#url'));
  assert.doesNotMatch(endereco, /localhost|127\.0\.0\.1/);
  passo(`QR lido: ${endereco}`);

  const entrar = async (nome: string, preparar: (page: Page) => Promise<void>) => {
    const j = await novaPagina(browser, nome, 390, 844);
    // Mede quanto tempo a imagem de intervalo fica na tela.
    await j.contexto.addInitScript(() => {
      const w = window as unknown as { medida: { inicio?: number; fim?: number } };
      w.medida = {};
      new MutationObserver(() => {
        const visivel = document.getElementById('imagem') !== null;
        if (visivel && w.medida.inicio === undefined) w.medida.inicio = performance.now();
        if (!visivel && w.medida.inicio !== undefined) w.medida.fim ??= performance.now();
      }).observe(document, { childList: true, subtree: true });
    });
    await j.page.goto(endereco);
    await j.page.fill('#nome', nome);
    await preparar(j.page);
    return j;
  };
  const escolher = async (page: Page, aba: string, valor: string) => {
    await page.click(`[data-aba="${aba}"]`);
    await page.click(aba === 'cor' ? `[data-cor="${valor}"]` : `[data-valor="${valor}"]`);
  };

  const ana = await entrar('Ana', async (p) => {
    await escolher(p, 'cor', '#e5484d');
    await escolher(p, 'chapeu', 'coroa');
    await escolher(p, 'camisa', 'estrela');
    await escolher(p, 'luvas', 'douradas');
    await escolher(p, 'rosto', 'estrelas');
  });
  await captura(ana.page, '02-personalizacao');
  const bia = await entrar('Bia', async (p) => {
    await escolher(p, 'cor', '#30a46c');
    await escolher(p, 'chapeu', 'bruxo');
    await escolher(p, 'camisa', 'listras');
  });
  const caio = await entrar('<b>Caio</b>', async (p) => { await p.click('#sortear'); });
  for (const j of [ana, bia, caio]) {
    await j.page.click('#pronto');
    await j.page.getByText('Tudo certo!').waitFor();
  }
  await telao.getByText('3 na sala, 3 prontos').waitFor();
  assert.equal(await telao.locator('.jogador b').count(), 0, 'nome não vira HTML');
  await captura(telao, '01-lobby');
  await telao.click('#iniciar');

  passo('Caio faz 2 pontos e fecha a aba; volta no mesmo ponto');
  await caio.page.getByText('Pergunta 1 de 8').waitFor();
  await captura(caio.page, '03-pergunta');
  await responder(caio.page, 1, true);
  await responder(caio.page, 2, true);
  await caio.page.getByText('Pergunta 3 de 8').waitFor();
  await caio.page.close();
  caio.page = await caio.contexto.newPage();
  caio.page.on('pageerror', (e) => erros.push(`caio: ${e.message}`));
  await caio.page.goto(endereco);
  await caio.page.getByText('Pergunta 3 de 8').waitFor();
  assert.match(await textoDe(caio.page, '#meus-pontos'), /200/);

  passo('Ana acerta 3 e pega o escudo');
  for (const n of [1, 2, 3]) await responder(ana.page, n, true);
  await ana.page.click('#poder-escudo');
  await ana.page.locator('#imagem').waitFor();
  await ana.page.click('#pular');
  await ana.page.getByText('Pergunta 4 de 8').waitFor();
  assert.match(await textoDe(ana.page, '#meu-escudo'), /2 perguntas/);

  passo('Bia acerta 3, pega a flecha: Ana (escudo) bloqueada, Caio atingido');
  for (const n of [1, 2, 3]) await responder(bia.page, n, true);
  await bia.page.click('#poder-flecha');
  const alvoAna = bia.page.locator('.alvo[data-nome="Ana"]');
  await alvoAna.waitFor();
  assert.equal(await alvoAna.isDisabled(), true);
  assert.match(await alvoAna.innerText(), /com escudo/);
  await captura(bia.page, '04-flecha');
  await bia.page.click('.alvo[data-nome="<b>Caio</b>"]');
  await caio.page.getByText('Você foi atingido por Bia: -100').waitFor();
  await captura(caio.page, '05-atingido');
  await caio.page.getByText('100 pontos').waitFor();

  passo('imagem da Bia some sozinha');
  await bia.page.locator('#imagem').waitFor();
  await captura(bia.page, '06-imagem');
  await bia.page.getByText('Pergunta 4 de 8').waitFor();
  const medida = await bia.page.evaluate(() => (window as unknown as { medida: { inicio: number; fim: number } }).medida);
  const duracao = medida.fim - medida.inicio;
  passo(`imagem ficou ${Math.round(duracao)} ms na tela`);
  assert.ok(Math.abs(duracao - 6000) <= 300, `duração ${duracao}`);

  passo('dono recarrega o telão e retoma a sessão');
  await telao.reload();
  await telao.locator('#placar .linha').nth(2).waitFor();
  await telao.getByText('Flecha de Bia acertou <b>Caio</b>').waitFor();
  await captura(telao, '07-painel');

  passo('todos terminam');
  // Ana: 8 acertos. Bia: 7. Caio: mais 1 acerto.
  for (const n of [4, 5, 6]) await responder(ana.page, n, true);
  await ana.page.click('#poder-nenhum');
  for (const n of [7, 8]) await responder(ana.page, n, true);
  await ana.page.getByText('Terminou, aguarde').waitFor();
  await captura(ana.page, '08-aguarde');

  for (const n of [4, 5, 6]) await responder(bia.page, n, true);
  await bia.page.click('#poder-escudo');
  await responder(bia.page, 7, true);
  await responder(bia.page, 8, false);

  await responder(caio.page, 3, true);
  await caio.page.click('#poder-nenhum');
  await caio.page.locator('#pular').click();
  for (const n of [4, 5, 6, 7, 8]) await responder(caio.page, n, false);

  await telao.locator('#podio .degrau').nth(2).waitFor();
  const lugar = (n: number) => telao.locator(`.lugar${n}`).innerText();
  assert.match(await lugar(1), /Ana[\s\S]*800 pontos[\s\S]*s/);
  assert.match(await lugar(2), /Bia[\s\S]*700 pontos/);
  assert.match(await lugar(3), /Caio[\s\S]*200 pontos/);
  await captura(telao, '09-podio');
  await caio.page.getByText('Fim de jogo!').waitFor();
  assert.equal(await textoDe(caio.page, '#posicao'), '3º de 3');
  assert.match(await textoDe(caio.page, '#meu-placar'), /200 pontos em \d/);
  await captura(caio.page, '10-final-celular');

  // O 422 é o da planilha com erro, enviada de propósito no começo.
  assert.deepEqual(erros.filter((e) => !(e.startsWith('dono:') && e.includes('422'))), [], 'erros no console do navegador');
  console.log('Partida de ponta a ponta: OK');
} finally {
  await browser.close();
  servidor.kill();
}
