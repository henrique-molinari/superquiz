// HTTP (telas, arquivos, upload e QR) e WebSocket.

import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import multipart, { type MultipartFile } from '@fastify/multipart';
import qrcode from 'qrcode-generator';
import { WebSocketServer, type WebSocket } from 'ws';
import { lerPlanilhaIsolada } from './planilha-isolada.ts';
import { criarImagem, LIMITE_IMAGENS, type Imagem } from './imagens.ts';
import { gerarCodigo, Sessao, type Conexao, type Jogador, type Relogio } from './sessao.ts';
import { urlPublica, type Config } from './config.ts';

export const OCIOSIDADE_MAXIMA_MS = 4 * 60 * 60 * 1000;
export const LIMITE_PLANILHA = 1024 * 1024;
export const LIMITE_MENSAGEM = 4 * 1024;
const MAX_SESSOES = 50;
const MAX_BYTES_IMAGENS = 300 * 1024 * 1024;
const MAX_SOCKETS = 600;
const MAX_SENHAS_ERRADAS = 10;
const JANELA_SENHAS_MS = 60_000;
const TAXA = { rajada: 30, porSegundo: 15, descartesAteFechar: 100 };

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export interface Opcoes {
  config: Config;
  relogio?: Relogio;
  intervaloLimpezaMs?: number;
}

export async function criarApp({ config, relogio, intervaloLimpezaMs = 60_000 }: Opcoes) {
  const app = Fastify({ bodyLimit: 16 * 1024 });
  const sessoes = new Map<string, Sessao>();
  const publico = fileURLToPath(new URL('../../web/', import.meta.url));
  const porta = () => {
    const endereco = app.server.address();
    return endereco && typeof endereco === 'object' ? endereco.port : config.porta;
  };

  app.addHook('onSend', async (_req, reply) => {
    reply.header('Content-Security-Policy', CSP);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
  });

  await app.register(multipart);
  await app.register(fastifyStatic, { root: publico, index: false });

  app.get('/', (_req, reply) => reply.redirect('/host'));
  app.get('/host', (_req, reply) => reply.sendFile('host.html'));
  app.get('/j', (_req, reply) => reply.sendFile('jogador.html'));
  app.get('/j/:codigo', (_req, reply) => reply.sendFile('jogador.html'));

  const buscar = (codigo: string) => sessoes.get(codigo.toUpperCase());

  /** Rotas do dono: exigem o segredo da sessão no cabeçalho x-segredo. */
  const sessaoDoDono = (req: FastifyRequest, reply: FastifyReply): Sessao | null => {
    const sessao = buscar((req.params as { codigo: string }).codigo);
    if (!sessao) {
      reply.code(404).send({ erro: 'Sessão não encontrada.' });
      return null;
    }
    if (!sessao.conferirSegredo(req.headers['x-segredo'])) {
      reply.code(403).send({ erro: 'Segredo da sessão ausente ou inválido.' });
      return null;
    }
    sessao.tocar();
    return sessao;
  };

  const resumir = (texto: string) => createHash('sha256').update(texto).digest();
  let erradas = 0;
  let inicioJanela = 0;

  app.post('/api/sessoes', (req, reply) => {
    if (config.senhaDono) {
      const senha = (req.body as { senha?: unknown } | undefined)?.senha;
      if (typeof senha !== 'string' || !senha) return reply.code(401).send({ erro: 'Digite a senha do dono.' });
      if (Date.now() - inicioJanela >= JANELA_SENHAS_MS) {
        inicioJanela = Date.now();
        erradas = 0;
      }
      if (erradas >= MAX_SENHAS_ERRADAS) {
        return reply.code(429).send({ erro: 'Muitas tentativas. Espere um minuto.' });
      }
      if (!timingSafeEqual(resumir(senha.trim()), resumir(config.senhaDono))) {
        erradas++;
        return reply.code(401).send({ erro: 'Senha incorreta.' });
      }
    }
    if (sessoes.size >= MAX_SESSOES) return reply.code(503).send({ erro: 'Há sessões demais abertas.' });
    let codigo = gerarCodigo();
    while (sessoes.has(codigo)) codigo = gerarCodigo();
    const sessao = new Sessao(codigo, `${urlPublica(config, porta())}/j/${codigo}`, config, relogio);
    sessoes.set(codigo, sessao);
    return reply.code(201).send({ codigo, segredo: sessao.segredo });
  });

  const emPreparo = (sessao: Sessao, reply: FastifyReply): boolean => {
    if (sessao.fase === 'preparo') return true;
    reply.code(409).send({ erro: 'O lobby já foi aberto; crie uma nova sessão para trocar os arquivos.' });
    return false;
  };

  const tratarUpload = (erro: unknown, reply: FastifyReply, limite: string) => {
    const codigo = (erro as { code?: string }).code ?? '';
    if (codigo === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ erro: `Arquivo maior que ${limite}.` });
    if (codigo === 'FST_FILES_LIMIT') return reply.code(413).send({ erro: 'Arquivos demais de uma vez.' });
    if (codigo.startsWith('FST_')) return reply.code(400).send({ erro: 'Envio inválido.' });
    throw erro;
  };

  app.post('/api/sessoes/:codigo/planilha', async (req, reply) => {
    const sessao = sessaoDoDono(req, reply);
    if (!sessao || !emPreparo(sessao, reply)) return reply;
    let dados: Buffer;
    try {
      const arquivo = await req.file({ limits: { fileSize: LIMITE_PLANILHA, files: 1 } });
      if (!arquivo) return reply.code(400).send({ erro: 'Nenhum arquivo enviado.' });
      dados = await arquivo.toBuffer();
    } catch (erro) {
      return tratarUpload(erro, reply, '1 MB');
    }
    const resultado = await lerPlanilhaIsolada(dados);
    // Planilha com erro não importa nada.
    sessao.perguntas = resultado.ok ? resultado.perguntas : [];
    if (!resultado.ok) return reply.code(422).send({ erros: resultado.erros, resumo: sessao.resumo() });
    return reply.send({ resumo: sessao.resumo() });
  });

  app.post('/api/sessoes/:codigo/imagens', async (req, reply) => {
    const sessao = sessaoDoDono(req, reply);
    if (!sessao || !emPreparo(sessao, reply)) return reply;
    const novas: { nome: string; imagem: Imagem }[] = [];
    const recusadas: string[] = [];
    try {
      const partes: AsyncIterable<MultipartFile> = req.files({
        limits: { fileSize: LIMITE_IMAGENS.bytes, files: LIMITE_IMAGENS.quantidade },
      });
      for await (const parte of partes) {
        const imagem = criarImagem(parte.filename, await parte.toBuffer());
        if (imagem) novas.push({ nome: parte.filename, imagem });
        else recusadas.push(parte.filename);
      }
    } catch (erro) {
      return tratarUpload(erro, reply, '3 MB');
    }
    if (recusadas.length) {
      return reply.code(422).send({
        erro: `Só PNG, JPG, WEBP e GIF são aceitos. Recusado: ${recusadas.slice(0, 5).join(', ')}`,
      });
    }
    const outras = [...sessoes.values()].filter((s) => s !== sessao);
    const bytes = [...outras.flatMap((s) => s.imagens), ...novas.map((n) => n.imagem)]
      .reduce((soma, i) => soma + i.dados.length, 0);
    if (bytes > MAX_BYTES_IMAGENS) return reply.code(503).send({ erro: 'Memória de imagens do servidor esgotada.' });
    // Ordem pelo nome do arquivo, como o dono vê na pasta.
    novas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
    sessao.imagens = novas.map((n) => n.imagem);
    return reply.send({ resumo: sessao.resumo() });
  });

  app.get('/img/:codigo/:arquivo', (req, reply) => {
    const { codigo, arquivo } = req.params as { codigo: string; arquivo: string };
    const imagem = buscar(codigo)?.encontrarImagem(arquivo);
    if (!imagem) return reply.code(404).send({ erro: 'Imagem não encontrada.' });
    return reply.header('Cache-Control', 'private, max-age=14400').type(imagem.tipo).send(imagem.dados);
  });

  app.get('/qr/:codigo', (req, reply) => {
    const codigo = (req.params as { codigo: string }).codigo.toUpperCase();
    if (!sessoes.has(codigo)) return reply.code(404).send({ erro: 'Sessão não encontrada.' });
    const qr = qrcode(0, 'M');
    qr.addData(`${urlPublica(config, porta())}/j/${codigo}`);
    qr.make();
    return reply.type('image/svg+xml').send(qr.createSvgTag({ cellSize: 8, margin: 32, scalable: true }));
  });

  // ---------- WebSocket ----------

  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITE_MENSAGEM });
  app.server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || wss.clients.size >= MAX_SOCKETS) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const vivos = new WeakSet<WebSocket>();

  wss.on('connection', (ws: WebSocket) => {
    vivos.add(ws);
    ws.on('pong', () => vivos.add(ws));
    ws.on('error', () => ws.terminate());

    let papel: { sessao: Sessao; jogador: Jogador | null } | null = null;
    let fichas = TAXA.rajada;
    let ultima = performance.now();
    let descartes = 0;

    const conexao: Conexao = {
      enviar: (mensagem) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(mensagem));
      },
      fechar: (motivo) => {
        conexao.enviar({ t: 'fim-conexao', motivo });
        ws.close(4000, motivo);
      },
    };
    const prazoEntrada = setTimeout(() => { if (!papel) ws.close(4001, 'sem identificação'); }, 10_000);

    ws.on('message', (dados, binario) => {
      const agora = performance.now();
      fichas = Math.min(TAXA.rajada, fichas + ((agora - ultima) / 1000) * TAXA.porSegundo);
      ultima = agora;
      if (fichas < 1) {
        if (++descartes > TAXA.descartesAteFechar) ws.close(1008, 'mensagens demais');
        return;
      }
      fichas -= 1;
      if (binario) return;
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(String(dados));
        if (!m || typeof m !== 'object') return;
      } catch {
        return;
      }

      if (!papel) {
        if (m.t !== 'host' && m.t !== 'entrar') return;
        const sessao = typeof m.codigo === 'string' ? buscar(m.codigo) : undefined;
        if (!sessao) {
          conexao.enviar({ t: 'erro', codigo: 'inexistente', texto: 'Sessão não encontrada. Confira o código no telão.' });
          return;
        }
        sessao.tocar();
        if (m.t === 'host') {
          if (!sessao.conferirSegredo(m.segredo)) {
            conexao.enviar({ t: 'erro', codigo: 'segredo', texto: 'Segredo da sessão inválido.' });
            return;
          }
          papel = { sessao, jogador: null };
          sessao.conectarDono(conexao);
        } else {
          const r = sessao.entrar(conexao, m.token);
          if (r.ok) papel = { sessao, jogador: r.jogador };
          else conexao.enviar({ t: 'erro', codigo: r.codigo, texto: r.texto });
        }
        return;
      }

      const { sessao, jogador } = papel;
      if (sessoes.get(sessao.codigo) !== sessao) return;
      sessao.tocar();
      if (!jogador) {
        if (m.t === 'abrirLobby') sessao.abrirLobby();
        else if (m.t === 'iniciar') sessao.iniciar();
        else if (m.t === 'tema') sessao.mudarTema(m.tema);
        else if (m.t === 'encerrar') sessao.encerrar();
        else if (m.t === 'atualizar') sessao.conectarDono(conexao);
        return;
      }
      // Uma conexão substituída não age mais pelo jogador.
      if (jogador.conexao !== conexao) return;
      switch (m.t) {
        case 'perfil': sessao.atualizarPerfil(jogador, m.nome, m.boneco, false); break;
        case 'pronto': sessao.atualizarPerfil(jogador, m.nome, m.boneco, true); break;
        case 'responder': sessao.responder(jogador, m.n, m.opcao); break;
        case 'poder': sessao.escolher(jogador, m.escolha); break;
        case 'mirar': sessao.mirar(jogador); break;
        case 'guardar': sessao.guardarFlecha(jogador); break;
        case 'flechar': sessao.flechar(jogador, m.alvo); break;
        case 'pular': sessao.pular(jogador, m.ordem); break;
      }
    });

    ws.on('close', () => {
      clearTimeout(prazoEntrada);
      if (!papel) return;
      if (papel.jogador) papel.sessao.desconectar(papel.jogador, conexao);
      else papel.sessao.desconectarDono(conexao);
    });
  });

  const batimento = setInterval(() => {
    for (const ws of wss.clients) {
      if (!vivos.has(ws)) { ws.terminate(); continue; }
      vivos.delete(ws);
      ws.ping();
    }
  }, 15_000);

  const limpar = (agora = Date.now()) => {
    for (const [codigo, sessao] of sessoes) {
      if (agora - sessao.ultimaAtividade >= OCIOSIDADE_MAXIMA_MS) {
        sessao.descartar();
        sessoes.delete(codigo);
      }
    }
  };
  const limpeza = setInterval(limpar, intervaloLimpezaMs);

  app.addHook('preClose', async () => {
    clearInterval(batimento);
    clearInterval(limpeza);
    for (const sessao of sessoes.values()) sessao.descartar();
    sessoes.clear();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  });

  return { app, sessoes, limpar };
}
