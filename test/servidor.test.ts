import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  abrirPartida, BONECO, Cliente, criarSessao, entrar, enviarArquivos, LETRA, planilhaDe, PNG_1PX, subirServidor,
} from './apoio.ts';
import { ipLocal } from '../src/config.ts';
import { posicionarImagens } from '../src/imagens.ts';

let servidor: Awaited<ReturnType<typeof subirServidor>>;
before(async () => { servidor = await subirServidor(); });
after(async () => { await servidor.app.close(); });
const base = () => servidor.base;

/** Responde a pergunta atual e devolve o feedback. */
async function responder(c: Cliente, certo: boolean) {
  const atual = c.ultima('tela');
  const p = atual?.tela === 'pergunta' ? atual : await c.tela('pergunta');
  const certa = (p.pergunta.n - 1) % 4;
  c.enviar({ t: 'responder', n: p.pergunta.n, opcao: LETRA[certo ? certa : (certa + 1) % 4] });
  return c.tela('feedback');
}
const CERTAS = Array.from({ length: 10 }, (_, i) => i % 4);

describe('sessão e entrada', () => {
  test('código tem 5 caracteres sem 0, O, 1, I, L', async () => {
    for (let i = 0; i < 20; i++) {
      assert.match((await criarSessao(base())).codigo, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{5}$/);
    }
    servidor.sessoes.clear();
  });

  test('código inexistente, lobby fechado e jogo iniciado dão mensagem clara', async () => {
    const entrada = async (codigo: string) => {
      const c = await Cliente.abrir(base());
      c.enviar({ t: 'entrar', codigo });
      const m = await c.esperar((x) => x.t === 'erro');
      await c.fechar();
      return m;
    };
    assert.equal((await entrada('ZZZZZ')).codigo, 'inexistente');

    const sessao = await criarSessao(base());
    assert.equal((await entrada(sessao.codigo)).codigo, 'fechada');

    const partida = await abrirPartida(base(), CERTAS);
    const a = await entrar(base(), partida.sessao.codigo.toLowerCase(), 'Ana');
    partida.dono.enviar({ t: 'iniciar' });
    await a.tela('pergunta');
    assert.equal((await entrada(partida.sessao.codigo)).codigo, 'iniciado');
  });

  test('iniciar exige um jogador pronto', async () => {
    const { sessao, dono } = await abrirPartida(base(), CERTAS);
    const c = await Cliente.abrir(base());
    c.enviar({ t: 'entrar', codigo: sessao.codigo });
    await c.tela('lobby');
    dono.enviar({ t: 'iniciar' });
    await esperar(100);
    assert.equal(servidor.sessoes.get(sessao.codigo)!.fase, 'lobby');
  });

  test('limite de 40 jogadores por sessão', async () => {
    const { sessao } = await abrirPartida(base(), CERTAS);
    const clientes = await Promise.all(Array.from({ length: 40 }, (_, i) => entrar(base(), sessao.codigo, `J${i}`)));
    const extra = await Cliente.abrir(base());
    extra.enviar({ t: 'entrar', codigo: sessao.codigo });
    assert.equal((await extra.esperar((m) => m.t === 'erro')).codigo, 'cheia');
    // Quem já está dentro continua conseguindo voltar.
    await clientes[0].fechar();
    const volta = await Cliente.abrir(base());
    volta.enviar({ t: 'entrar', codigo: sessao.codigo, token: clientes[0].token });
    assert.equal((await volta.tela('lobby')).eu.nome, 'J0');
  });

  test('nome é limpo, cortado em 16 e não se repete; boneco inválido é ignorado', async () => {
    const { sessao } = await abrirPartida(base(), CERTAS);
    const a = await entrar(base(), sessao.codigo, `  Zé${String.fromCharCode(0, 0x202e)}   <b>da  Silva Sauro  `);
    assert.equal(a.ultima('tela')!.eu.nome, 'Zé <b>da Silva S');
    const b = await entrar(base(), sessao.codigo, 'zé <b>da silva s');
    assert.equal(b.ultima('tela')!.eu.nome, 'zé <b>da silva 2');
    b.enviar({ t: 'pronto', nome: 'Bia', boneco: { ...BONECO, camisa: '<svg onload=1>' } });
    const tela = await b.esperar((m) => m.t === 'tela' && m.eu.nome === 'Bia');
    assert.deepEqual(tela.eu.boneco, BONECO, 'mantém o último boneco válido');
  });

  test('sessão ociosa por 4 horas é apagada', async () => {
    const { codigo } = await criarSessao(base());
    servidor.limpar(Date.now() + 4 * 3600_000 - 5000);
    assert.ok(servidor.sessoes.has(codigo));
    servidor.limpar(Date.now() + 4 * 3600_000 + 1000);
    assert.equal(servidor.sessoes.size, 0);
  });
});

describe('segurança', () => {
  test('a resposta certa não trafega antes de o jogador responder', async () => {
    const { sessao, dono } = await abrirPartida(base(), [2, 1]);
    const a = await entrar(base(), sessao.codigo, 'Ana');
    dono.enviar({ t: 'iniciar' });
    const p = await a.tela('pergunta');
    assert.deepEqual(Object.keys(p.pergunta).sort(), ['n', 'opcoes', 'texto', 'total']);
    assert.deepEqual(Object.keys(p.pergunta.opcoes), ['A', 'B', 'C', 'D']);
    for (const bruta of [...a.brutas, ...dono.brutas]) {
      assert.doesNotMatch(bruta, /certa|correta|gabarito|escolhida/i);
    }
    a.enviar({ t: 'responder', n: 1, opcao: 'A' });
    const f = await a.tela('feedback');
    assert.equal(f.certa, 'C');
    assert.equal(f.acertou, undefined);
    assert.equal(f.escolhida, 'A');
    const p2 = await a.tela('pergunta');
    assert.equal(p2.certa, undefined);
    assert.doesNotMatch(a.brutas.at(-1)!, /certa|escolhida/i);
    assert.doesNotMatch(dono.brutas.join(), /"certa"|Opção C/);
  });

  test('resposta repetida ou fora de hora é ignorada', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0]);
    const a = await entrar(base(), sessao.codigo, 'Ana');
    dono.enviar({ t: 'iniciar' });
    await a.tela('pergunta');
    a.enviar({ t: 'responder', n: 2, opcao: 'A' });
    a.enviar({ t: 'responder', n: 1, opcao: 'A' });
    a.enviar({ t: 'responder', n: 1, opcao: 'A' });
    const f = await a.tela('feedback');
    assert.equal(f.eu.pontos, 100);
    const p2 = await a.tela('pergunta');
    assert.equal(p2.eu.pontos, 100);
    assert.equal(p2.eu.respondidas, 1);
  });

  test('comandos do dono exigem o segredo', async () => {
    const sessao = await criarSessao(base());
    const falso = { codigo: sessao.codigo, segredo: 'x'.repeat(sessao.segredo.length) };
    const planilha = [{ nome: 'p.csv', dados: planilhaDe([0]) }];
    assert.equal((await enviarArquivos(base(), falso, 'planilha', planilha)).status, 403);
    assert.equal((await enviarArquivos(base(), falso, 'imagens', planilha)).status, 403);
    const c = await Cliente.abrir(base());
    c.enviar({ t: 'host', ...falso });
    assert.equal((await c.esperar((m) => m.t === 'erro')).codigo, 'segredo');
    c.enviar({ t: 'abrirLobby' });
    await esperar(80);
    assert.equal(servidor.sessoes.get(sessao.codigo)!.fase, 'preparo');

    // Um jogador não vira dono mandando comandos de dono.
    const partida = await abrirPartida(base(), [0]);
    const a = await entrar(base(), partida.sessao.codigo, 'Ana');
    a.enviar({ t: 'iniciar' });
    a.enviar({ t: 'encerrar' });
    await esperar(80);
    assert.equal(servidor.sessoes.get(partida.sessao.codigo)!.fase, 'lobby');
  });

  test('upload: planilha com erro não importa; limites de tamanho e tipo', async () => {
    const sessao = await criarSessao(base());
    const envia = (rota: 'planilha' | 'imagens', nome: string, dados: Buffer) =>
      enviarArquivos(base(), sessao, rota, [{ nome, dados }]);
    assert.deepEqual((await envia('planilha', 'p.csv', planilhaDe([0, 1]))).corpo.resumo.perguntas, 2);
    const ruim = await envia('planilha', 'p.csv', planilhaDe([9]));
    assert.equal(ruim.status, 422);
    assert.equal(ruim.corpo.erros[0].linha, 2);
    assert.equal(ruim.corpo.resumo.perguntas, 0);
    assert.equal((await envia('planilha', 'p.csv', Buffer.alloc(1024 * 1024 + 1, 'a'))).status, 413);

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    assert.equal((await envia('imagens', 'x.svg', svg)).status, 422);
    assert.equal((await envia('imagens', 'disfarce.png', svg)).status, 422);
    assert.equal((await envia('imagens', 'g.png', Buffer.concat([PNG_1PX, Buffer.alloc(3 * 1024 * 1024)]))).status, 413);
    const muitas = Array.from({ length: 31 }, (_, i) => ({ nome: `${i}.png`, dados: PNG_1PX }));
    assert.equal((await enviarArquivos(base(), sessao, 'imagens', muitas)).status, 413);
    assert.equal((await enviarArquivos(base(), sessao, 'imagens', muitas.slice(0, 30))).corpo.resumo.imagens, 30);

    await envia('imagens', '../../03-festa.exe', PNG_1PX);
    const [imagem] = servidor.sessoes.get(sessao.codigo)!.imagens;
    assert.match(imagem.arquivo, /^[0-9a-f]{24}\.png$/);
    const r = await fetch(`${base()}/img/${sessao.codigo}/${imagem.arquivo}`);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(`${base()}/img/${sessao.codigo}/..%2f..%2fpackage.json`)).status, 404);
  });

  test('mensagem acima de 4 KB derruba a conexão', async () => {
    const c = await Cliente.abrir(base());
    c.enviar({ t: 'entrar', codigo: 'A'.repeat(5000) });
    await assert.rejects(c.esperar(() => false, 2000));
    assert.equal(c.fechado?.codigo, 1009);
  });

  test('limite de taxa por conexão', async () => {
    const c = await Cliente.abrir(base());
    for (let i = 0; i < 300; i++) c.enviar({ t: 'entrar', codigo: 'ZZZZZ' });
    await assert.rejects(c.esperar(() => false, 3000));
    assert.equal(c.fechado?.codigo, 1008);
    assert.ok(c.mensagens.length <= 40, `respondeu ${c.mensagens.length}`);
  });

  test('cabeçalhos de segurança e nenhuma referência externa nas telas', async () => {
    for (const rota of ['/host', '/j/ABCDE']) {
      const r = await fetch(base() + rota);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-security-policy')!, /default-src 'self'.*script-src 'self'/);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.doesNotMatch(await r.text(), /(src|href)="(https?:)?\/\//);
    }
  });
});

describe('poderes', () => {
  test('escudo bloqueia a flecha, que não é gasta; depois acerta e avisa o alvo', async () => {
    const { sessao, dono } = await abrirPartida(base(), CERTAS);
    const ana = await entrar(base(), sessao.codigo, 'Ana');
    const bia = await entrar(base(), sessao.codigo, 'Bia');
    const caio = await entrar(base(), sessao.codigo, 'Caio');
    dono.enviar({ t: 'iniciar' });

    for (let i = 0; i < 3; i++) await responder(ana, true);
    await ana.tela('poder');
    ana.enviar({ t: 'poder', escolha: 'escudo' });
    assert.equal((await ana.tela('pergunta')).eu.escudo, 2);

    for (let i = 0; i < 3; i++) await responder(bia, true);
    await bia.tela('poder');
    bia.enviar({ t: 'poder', escolha: 'flecha' });
    const mira = await bia.tela('mirar');
    const alvo = (nome: string) => mira.alvos.find((a: { nome: string }) => a.nome === nome);
    assert.equal(alvo('Ana').motivo, 'escudo');
    assert.equal(alvo('Caio').motivo, 'pontos');
    assert.equal(alvo('Bia'), undefined);

    bia.enviar({ t: 'flechar', alvo: alvo('Ana').id });
    const falha = await bia.esperar((m) => m.t === 'aviso');
    assert.equal(falha.flechaOk, false);
    assert.match(falha.texto, /escudo.*continua com você/);
    assert.equal((await bia.tela('mirar')).eu.temFlecha, true);

    // Ana responde 2 vezes: o escudo acaba.
    await responder(ana, false);
    await responder(ana, false);
    await ana.tela('pergunta');
    bia.enviar({ t: 'flechar', alvo: alvo('Ana').id });
    const certo = await bia.esperar((m) => m.t === 'aviso' && m.flechaOk === true);
    assert.match(certo.texto, /Ana/);
    const atingida = await ana.esperar((m) => m.t === 'aviso' && m.tipo === 'atingido');
    assert.equal(atingida.texto, 'Você foi atingido por Bia: -100');
    assert.equal((await ana.esperar((m) => m.t === 'eu')).eu.pontos, 200);
    const depois = await bia.tela('pergunta');
    assert.equal(depois.eu.temFlecha, false);
    const painel = await dono.esperar((m) => m.t === 'sala' && m.eventos.some(
      (e: { texto: string }) => e.texto === 'Flecha de Bia acertou Ana'));
    assert.ok(painel.eventos.some((e: { texto: string }) => e.texto === 'Bia acertou 3 seguidas'));
    void caio;
  });

  test('mirar durante a pergunta abre o alvo depois de responder; jogador que terminou não é alvo', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 1, 2, 3, 0]);
    const ana = await entrar(base(), sessao.codigo, 'Ana');
    const bia = await entrar(base(), sessao.codigo, 'Bia');
    dono.enviar({ t: 'iniciar' });
    for (let i = 0; i < 5; i++) {
      await responder(bia, true);
      if (i === 2) {
        await bia.tela('poder');
        bia.enviar({ t: 'poder', escolha: 'nenhum' });
      }
    }
    await bia.tela('terminou');
    for (let i = 0; i < 3; i++) await responder(ana, true);
    await ana.tela('poder');
    ana.enviar({ t: 'poder', escolha: 'flecha' });
    assert.deepEqual((await ana.tela('mirar')).alvos, []);
    const biaId = bia.ultima('tela')!.eu.id;
    ana.enviar({ t: 'flechar', alvo: biaId });
    assert.match((await ana.esperar((m) => m.t === 'aviso')).texto, /já terminou.*continua com você/);
    ana.enviar({ t: 'guardar' });

    await ana.tela('pergunta');
    ana.enviar({ t: 'mirar' });
    assert.equal((await ana.esperar((m) => m.t === 'eu')).eu.querMirar, true);
    ana.enviar({ t: 'flechar', alvo: biaId });
    ana.enviar({ t: 'responder', n: 4, opcao: 'D' });
    await ana.tela('mirar');
    ana.enviar({ t: 'guardar' });
    assert.equal((await ana.tela('pergunta')).eu.temFlecha, true);
  });
});

describe('fim de jogo, reconexão e painel', () => {
  test('termina quando todos terminam, com ranking por pontos e tempo', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0]);
    const ana = await entrar(base(), sessao.codigo, 'Ana');
    const bia = await entrar(base(), sessao.codigo, 'Bia');
    dono.enviar({ t: 'iniciar' });
    await ana.tela('pergunta');
    await bia.tela('pergunta');
    await esperar(150);
    for (const [c, n] of [[bia, 1], [bia, 2]] as const) {
      c.enviar({ t: 'responder', n, opcao: 'A' });
      if (n === 1) await c.tela('pergunta');
    }
    assert.equal((await bia.tela('terminou')).posicao, 1);
    ana.enviar({ t: 'responder', n: 1, opcao: 'A' });
    await ana.tela('pergunta');
    await esperar(100);
    ana.enviar({ t: 'responder', n: 2, opcao: 'A' });
    const fimAna = await ana.tela('fim');
    assert.equal(fimAna.posicao, 2);
    assert.equal(fimAna.eu.pontos, 200);
    const sala = await dono.esperar((m) => m.t === 'sala' && m.fase === 'fim');
    assert.deepEqual(sala.jogadores.map((j: { nome: string }) => j.nome), ['Bia', 'Ana']);
    assert.ok(sala.jogadores[1].tempoMs > sala.jogadores[0].tempoMs);
  });

  test('dono encerra com jogador no meio', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0, 0]);
    const ana = await entrar(base(), sessao.codigo, 'Ana');
    dono.enviar({ t: 'iniciar' });
    await ana.tela('pergunta');
    dono.enviar({ t: 'encerrar' });
    assert.equal((await ana.tela('fim')).posicao, 1);
    ana.enviar({ t: 'responder', n: 1, opcao: 'A' });
    await esperar(80);
    assert.equal(ana.ultima('tela')!.eu.pontos, 0);
  });

  test('jogador volta na mesma pergunta e o tempo continua contando; dono retoma', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0]);
    let ana = await entrar(base(), sessao.codigo, 'Ana');
    const token = ana.token;
    dono.enviar({ t: 'iniciar' });
    await ana.tela('pergunta');
    ana.enviar({ t: 'responder', n: 1, opcao: 'A' });
    await ana.tela('pergunta');
    await ana.fechar();
    await dono.fechar();
    await esperar(200);

    ana = await Cliente.abrir(base());
    ana.enviar({ t: 'entrar', codigo: sessao.codigo, token });
    const volta = await ana.tela('pergunta');
    assert.equal(volta.pergunta.n, 2);
    assert.equal(volta.eu.pontos, 100);
    assert.equal(volta.eu.nome, 'Ana');
    ana.enviar({ t: 'responder', n: 2, opcao: 'A' });
    assert.ok((await ana.tela('feedback')).eu.tempoMs >= 200);

    const dono2 = await Cliente.abrir(base());
    dono2.enviar({ t: 'host', ...sessao });
    const sala = await dono2.esperar((m) => m.t === 'sala');
    assert.equal(sala.jogadores[0].nome, 'Ana');
    assert.equal(sala.url, `${sala.url.split('/j/')[0]}/j/${sessao.codigo}`);
  });

  test('queda durante o feedback: a próxima pergunta só começa a contar na volta', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0]);
    let ana = await entrar(base(), sessao.codigo, 'Ana');
    const token = ana.token;
    dono.enviar({ t: 'iniciar' });
    await ana.tela('pergunta');
    ana.enviar({ t: 'responder', n: 1, opcao: 'A' });
    const antes = (await ana.tela('feedback')).eu.tempoMs;
    await ana.fechar();
    await esperar(400);
    ana = await Cliente.abrir(base());
    ana.enviar({ t: 'entrar', codigo: sessao.codigo, token });
    await ana.tela('pergunta');
    ana.enviar({ t: 'responder', n: 2, opcao: 'A' });
    const f = await ana.tela('fim').catch(() => ana.ultima('tela')!);
    assert.ok(f.eu.tempoMs - antes < 300, `contou ${f.eu.tempoMs - antes} ms`);
  });

  test('o painel é atualizado no máximo poucas vezes por segundo', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0]);
    const a = await entrar(base(), sessao.codigo, 'Ana');
    await esperar(300);
    const antes = dono.mensagens.length;
    for (let i = 0; i < 25; i++) {
      a.enviar({ t: 'perfil', nome: `Ana${i}`, boneco: BONECO });
      await esperar(40);
    }
    await esperar(300);
    const recebidas = dono.mensagens.length - antes;
    assert.ok(recebidas >= 2 && recebidas <= 7, `${recebidas} atualizações em ~1,3 s`);
  });
});

describe('paleta da sala', () => {
  test('o dono escolhe, os celulares recebem e jogador não altera', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0]);
    const a = await entrar(base(), sessao.codigo, 'Ana');
    assert.equal(a.ultima('tela')!.tema, 'noite');
    dono.enviar({ t: 'tema', tema: 'menta' });
    assert.equal((await a.esperar((m) => m.t === 'tema')).tema, 'menta');
    assert.equal((await dono.esperar((m) => m.t === 'sala' && m.tema === 'menta')).tema, 'menta');
    dono.enviar({ t: 'tema', tema: '__proto__' });
    a.enviar({ t: 'tema', tema: 'rosa' });
    const b = await entrar(base(), sessao.codigo, 'Bia');
    assert.equal(b.ultima('tela')!.tema, 'menta');
    dono.enviar({ t: 'iniciar' });
    await a.tela('pergunta');
    dono.enviar({ t: 'tema', tema: 'rosa' });
    await esperar(80);
    assert.equal(servidor.sessoes.get(sessao.codigo)!.tema, 'menta');
  });
});

describe('imagens', () => {
  test('posição por prefixo ou distribuída por igual', () => {
    const p = (...v: (number | null)[]) => v.map((prefixo) => ({ prefixo }));
    assert.deepEqual(posicionarImagens(p(3, 0, 99), 10), [3, 0, 10]);
    assert.deepEqual(posicionarImagens(p(null), 10), [5]);
    assert.deepEqual(posicionarImagens(p(null, null, null), 20), [5, 10, 15]);
    assert.deepEqual(posicionarImagens(p(null, null), 1), [1, 1]);
  });

  test('some sozinha em 3 s (tolerância de 300 ms) e "Pular" avança na hora', async () => {
    const { sessao, dono } = await abrirPartida(base(), [0, 0, 0], [
      { nome: '01-primeira.png', dados: PNG_1PX }, { nome: '02-segunda.png', dados: PNG_1PX },
    ]);
    const a = await entrar(base(), sessao.codigo, 'Ana');
    dono.enviar({ t: 'iniciar' });
    await a.tela('pergunta');
    a.enviar({ t: 'responder', n: 1, opcao: 'A' });
    await a.tela('imagem');
    const inicio = performance.now();
    const p2 = await a.tela('pergunta');
    const durou = performance.now() - inicio;
    assert.equal(p2.pergunta.n, 2);
    assert.ok(Math.abs(durou - 3000) <= 300, `ficou ${Math.round(durou)} ms`);
    assert.equal(p2.eu.tempoMs < 1000, true, 'o tempo da imagem não conta');

    a.enviar({ t: 'responder', n: 2, opcao: 'A' });
    const img = await a.tela('imagem');
    const t = performance.now();
    a.enviar({ t: 'pular', ordem: img.imagem.ordem });
    await a.tela('pergunta');
    assert.ok(performance.now() - t < 500);
  });

  test('descobre o IPv4 da rede local, nunca o localhost nem adaptador virtual', () => {
    const rede = (address: string, internal = false) => [{
      address, internal, family: 'IPv4' as const, netmask: '', mac: '', cidr: null,
    }];
    assert.equal(ipLocal({
      lo: rede('127.0.0.1', true),
      'vEthernet (WSL)': rede('172.20.0.1'),
      'VirtualBox Host-Only Network': rede('192.168.56.1'),
      'Wi-Fi': rede('192.168.0.23'),
    }), '192.168.0.23');
    assert.equal(ipLocal({ lo: rede('127.0.0.1', true) }), null);
  });
});
