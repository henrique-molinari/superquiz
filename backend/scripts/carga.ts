// Carga: 30 e depois 40 jogadores em uma partida de 20 perguntas, com escudo e flecha.
// Mede o tempo até a confirmação de cada resposta e confere o ranking final.
// Uso: npm run carga            (sobe um servidor próprio, em outro processo)
//      npm run carga -- 30      (só um tamanho de turma)

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpus, release, totalmem, type } from 'node:os';
import { fileURLToPath } from 'node:url';
import { abrirPartida, BONECO, Cliente, LETRA, type Mensagem } from '../test/apoio.ts';

const PERGUNTAS = 20;
const META_P95_MS = 300;
const PORTA = Number(process.env.PORTA_CARGA ?? 3218);
const CERTAS = Array.from({ length: PERGUNTAS }, (_, i) => (i * 7) % 4);
const BASE = `http://127.0.0.1:${PORTA}`;

const percentil = (valores: number[], p: number) =>
  [...valores].sort((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * valores.length) - 1)];

async function subir() {
  const processo = spawn(process.execPath, ['backend/src/main.ts'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...process.env, PORT: String(PORTA), FEEDBACK_MS: '1500', IMAGEM_MS: '3000' },
  });
  await new Promise<void>((ok, falha) => {
    processo.stdout.on('data', (d) => { if (String(d).includes('no ar')) ok(); });
    processo.stderr.on('data', (d) => process.stderr.write(d));
    processo.once('exit', () => falha(new Error('o servidor não subiu')));
  });
  return processo;
}

async function partida(total: number) {
  const { sessao, dono } = await abrirPartida(BASE, CERTAS);
  const latencias: number[] = [];
  const falhas: string[] = [];
  const contagem = { escudos: 0, flechas: 0, acertosDeFlecha: 0, recusas: 0 };

  const jogadores = await Promise.all(Array.from({ length: total }, async (_, i) => {
    const cliente = await Cliente.abrir(BASE);
    const j = {
      i, cliente, id: '', acertos: 0, atingido: 0, respostas: 0, tempoMedido: 0,
      terminou: Promise.resolve(), enviadaEm: 0, poderes: 0, tentativas: 0,
    };
    cliente.enviar({ t: 'entrar', codigo: sessao.codigo });
    j.id = (await cliente.tela('lobby')).eu.id;
    cliente.enviar({ t: 'pronto', nome: `Jogador ${i + 1}`, boneco: BONECO });
    await cliente.esperar((m) => m.t === 'tela' && m.eu.pronto);

    let fim: () => void;
    j.terminou = new Promise((ok) => { fim = ok; });
    cliente.ws.on('message', (dados) => {
      const m = JSON.parse(String(dados)) as Mensagem;
      if (m.t === 'erro') falhas.push(`${i}: ${m.texto}`);
      if (m.t === 'aviso' && m.flechaOk === true) {
        contagem.acertosDeFlecha++;
        porId.get(m.alvo)!.atingido++;
      } else if (m.t === 'aviso' && m.flechaOk === false) {
        contagem.recusas++;
      } else if (m.t === 'aviso' && m.tipo === 'erro') {
        falhas.push(`${i}: ${m.texto}`);
      }
      if (m.t !== 'tela') return;

      if (m.tela === 'pergunta') {
        const n = m.pergunta.n;
        j.tentativas = 0;
        // Cada jogador erra em um padrão próprio e "pensa" um tempo próprio.
        const acerta = (n + i) % (4 + (i % 6)) !== 0;
        setTimeout(() => {
          const certa = CERTAS[n - 1];
          j.enviadaEm = performance.now();
          if (acerta) j.acertos++;
          cliente.enviar({ t: 'responder', n, opcao: LETRA[acerta ? certa : (certa + 1) % 4] });
        }, 100 + i * 30);
      } else if (m.tela === 'feedback') {
        const espera = performance.now() - j.enviadaEm;
        latencias.push(espera);
        j.tempoMedido += espera + 100 + i * 30;
        j.respostas++;
      } else if (m.tela === 'poder') {
        const ordem = (i + j.poderes++) % 3;
        const escolha = ordem === 0 ? 'escudo' : ordem === 1 && !m.eu.temFlecha ? 'flecha' : 'nenhum';
        if (escolha === 'escudo') contagem.escudos++;
        if (escolha === 'flecha') contagem.flechas++;
        cliente.enviar({ t: 'poder', escolha });
      } else if (m.tela === 'mirar') {
        const livre = m.alvos.find((a: Mensagem) => !a.motivo);
        // Um em cada três tenta primeiro um alvo protegido: o servidor precisa recusar.
        const protegido = m.alvos.find((a: Mensagem) => a.motivo === 'escudo');
        const tentativa = j.tentativas++;
        if (tentativa === 0 && i % 3 === 0 && protegido) cliente.enviar({ t: 'flechar', alvo: protegido.id });
        else if (tentativa < 2 && livre) cliente.enviar({ t: 'flechar', alvo: livre.id });
        else cliente.enviar({ t: 'guardar' });
      } else if (m.tela === 'terminou' || m.tela === 'fim') {
        fim();
      }
    });
    return j;
  }));
  const porId = new Map(jogadores.map((j) => [j.id, j]));

  const inicio = performance.now();
  dono.enviar({ t: 'iniciar' });
  const prazo = setTimeout(() => {
    console.error('A partida não terminou em 5 minutos.');
    process.exit(1);
  }, 300_000);
  await Promise.all(jogadores.map((j) => j.terminou));
  const sala = await dono.esperar((m) => m.t === 'sala' && m.fase === 'fim', 10_000);
  clearTimeout(prazo);
  const duracao = (performance.now() - inicio) / 1000;

  // Ranking esperado, calculado só com o que o script viu: pontos e, no empate, quem respondeu mais rápido.
  const pontos = (j: (typeof jogadores)[number]) => 100 * j.acertos - 100 * j.atingido;
  const esperado = [...jogadores].sort((a, b) => pontos(b) - pontos(a) || a.i - b.i);
  assert.deepEqual(
    sala.jogadores.map((s: Mensagem) => [s.nome, s.pontos]),
    esperado.map((j) => [`Jogador ${j.i + 1}`, pontos(j)]),
    'ranking final diferente do esperado',
  );
  const desvios = sala.jogadores.map((s: Mensagem) => Math.abs(porId.get(s.id)!.tempoMedido - s.tempoMs) / PERGUNTAS);

  const abertos = jogadores.filter((j) => !j.cliente.fechado).length;
  await Promise.all([...jogadores.map((j) => j.cliente.fechar()), dono.fechar()]);

  assert.equal(latencias.length, total * PERGUNTAS, 'respostas sem confirmação');
  assert.deepEqual(falhas, []);
  assert.equal(abertos, total, 'conexões caíram durante a partida');

  const p95 = percentil(latencias, 95);
  const ms = (v: number) => `${v.toFixed(1)} ms`;
  console.log(`\n${total} jogadores, ${PERGUNTAS} perguntas, ${duracao.toFixed(1)} s de partida`);
  console.log(`  respostas confirmadas: ${latencias.length} | erros: 0 | ranking: igual ao esperado`);
  console.log(`  confirmação: p50 ${ms(percentil(latencias, 50))}, p95 ${ms(p95)}, `
    + `p99 ${ms(percentil(latencias, 99))}, máx ${ms(Math.max(...latencias))}`);
  console.log(`  escudos ${contagem.escudos}, flechas pegas ${contagem.flechas}, `
    + `flechas que acertaram ${contagem.acertosDeFlecha}, recusadas ${contagem.recusas}`);
  console.log(`  diferença de tempo servidor x cliente, por resposta: máx ${ms(Math.max(...desvios))}`);
  assert.ok(p95 < META_P95_MS, `p95 ${p95} ms acima da meta`);
  assert.ok(contagem.acertosDeFlecha > 0 && contagem.escudos > 0, 'os poderes não foram exercitados');
}

console.log(`Máquina: ${cpus()[0].model.trim()} (${cpus().length} threads), `
  + `${Math.round(totalmem() / 2 ** 30)} GB, ${type()} ${release()}, Node ${process.version}`);
console.log('Servidor e clientes na mesma máquina, via 127.0.0.1 (não mede o Wi-Fi).');
const servidor = await subir();
try {
  const turmas = process.argv.slice(2).map(Number).filter(Boolean);
  for (const total of turmas.length ? turmas : [30, 40]) await partida(total);
  console.log('\nCarga: OK');
} finally {
  servidor.kill();
}
