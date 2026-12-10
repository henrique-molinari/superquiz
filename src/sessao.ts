// Estado de uma sessão e o fluxo do jogo. Toda decisão é tomada aqui, no servidor.

import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { TEMA_PADRAO, temaValido } from '../public/js/temas.js';
import { sortearBoneco, validarBoneco, type Boneco } from '../public/js/boneco-opcoes.js';
import {
  escolherPoder, motivoAlvoInvalido, novoCompetidor, ranking, registrarResposta, terminou, usarFlecha,
  type Competidor, type MotivoAlvo, type Poder,
} from './regras.ts';
import { posicionarImagens, type Imagem } from './imagens.ts';
import { LETRAS, type Letra, type Pergunta } from './planilha.ts';

export const MAX_JOGADORES = 40;
export const MAX_NOME = 16;
const INTERVALO_PAINEL_MS = 250;
const MAX_EVENTOS = 8;
const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface Relogio {
  agora(): number;
  agendar(ms: number, fn: () => void): () => void;
}

export const relogioReal: Relogio = {
  agora: () => performance.now(),
  agendar: (ms, fn) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

export interface Conexao {
  enviar(mensagem: object): void;
  fechar(motivo: 'substituida' | 'expirada' | 'removido'): void;
}

export interface Tempos {
  feedbackMs: number;
  imagemMs: number;
}

export type FaseSessao = 'preparo' | 'lobby' | 'jogando' | 'fim';
type Etapa = 'lobby' | 'pergunta' | 'feedback' | 'poder' | 'mirar' | 'imagem' | 'terminou' | 'fim';

export interface Jogador extends Competidor {
  token: string;
  nome: string;
  boneco: Boneco;
  pronto: boolean;
  conexao: Conexao | null;
  etapa: Etapa;
  /** Instante do primeiro envio da pergunta atual; null = ainda não enviada. */
  enviadaEm: number | null;
  ultima: { escolhida: Letra; certa: Letra } | null;
  querMirar: boolean;
  /** Índices das imagens que faltam mostrar antes da próxima pergunta. */
  filaImagens: number[];
  cancelar: (() => void) | null;
}

const TEXTO_MOTIVO: Record<MotivoAlvo | 'sem-flecha', string> = {
  'sem-flecha': 'Você não tem flecha.',
  proprio: 'Você não pode atingir a si mesmo.',
  terminou: 'Esse jogador já terminou.',
  escudo: 'Esse jogador está com escudo.',
  pontos: 'Esse jogador tem menos de 100 pontos.',
};

export function limparNome(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  const limpo = valor.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...limpo].slice(0, MAX_NOME).join('').trim();
}

export function gerarCodigo(): string {
  return Array.from({ length: 5 }, () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]).join('');
}

export class Sessao {
  readonly codigo: string;
  readonly segredo = randomBytes(24).toString('base64url');
  fase: FaseSessao = 'preparo';
  tema = TEMA_PADRAO;
  perguntas: Pergunta[] = [];
  imagens: Imagem[] = [];
  ultimaAtividade: number;

  private jogadores = new Map<string, Jogador>();
  private posicoes: number[] = [];
  private donos = new Set<Conexao>();
  private eventos: { id: number; texto: string }[] = [];
  private proximoEvento = 1;
  private proximaChegada = 1;
  private cancelarPainel: (() => void) | null = null;
  private url: string;
  private tempos: Tempos;
  private relogio: Relogio;

  constructor(codigo: string, url: string, tempos: Tempos, relogio: Relogio = relogioReal) {
    this.codigo = codigo;
    this.url = url;
    this.tempos = tempos;
    this.relogio = relogio;
    this.ultimaAtividade = Date.now();
  }

  tocar(): void {
    this.ultimaAtividade = Date.now();
  }

  conferirSegredo(valor: unknown): boolean {
    if (typeof valor !== 'string') return false;
    const a = Buffer.from(valor);
    const b = Buffer.from(this.segredo);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  resumo() {
    return { perguntas: this.perguntas.length, imagens: this.imagens.length };
  }

  encontrarImagem(arquivo: string): Imagem | undefined {
    return this.imagens.find((i) => i.arquivo === arquivo);
  }

  descartar(): void {
    this.cancelarPainel?.();
    for (const j of this.jogadores.values()) {
      j.cancelar?.();
      j.conexao?.fechar('expirada');
    }
    for (const d of this.donos) d.fechar('expirada');
    this.jogadores.clear();
    this.donos.clear();
    this.imagens = [];
  }

  // ---------- dono ----------

  conectarDono(conexao: Conexao): void {
    this.donos.add(conexao);
    conexao.enviar(this.visaoDono());
  }

  desconectarDono(conexao: Conexao): void {
    this.donos.delete(conexao);
  }

  /** A paleta vale para o telão e os celulares; só muda antes de o jogo começar. */
  mudarTema(tema: unknown): void {
    if ((this.fase !== 'preparo' && this.fase !== 'lobby') || !temaValido(tema)) return;
    this.tema = tema;
    for (const j of this.jogadores.values()) j.conexao?.enviar({ t: 'tema', tema });
    this.atualizarDono(true);
  }

  abrirLobby(): boolean {
    if (this.fase !== 'preparo' || this.perguntas.length === 0) return false;
    this.fase = 'lobby';
    this.atualizarDono();
    return true;
  }

  iniciar(): boolean {
    if (this.fase !== 'lobby') return false;
    if (![...this.jogadores.values()].some((j) => j.pronto)) return false;
    // Quem não confirmou e já saiu não participa.
    for (const j of this.jogadores.values()) {
      if (!j.pronto && !j.conexao) this.jogadores.delete(j.id);
    }
    for (const j of this.jogadores.values()) {
      if (!j.nome) j.nome = this.nomeUnico(`Jogador ${j.ordemChegada}`, j);
      else if (!j.pronto) j.nome = this.nomeUnico(j.nome, j);
    }
    this.fase = 'jogando';
    this.posicoes = posicionarImagens(this.imagens, this.perguntas.length);
    for (const j of this.jogadores.values()) {
      j.filaImagens = this.imagensDepoisDe(0);
      this.precarregar(j);
      this.avancar(j);
    }
    this.atualizarDono(true);
    return true;
  }

  encerrar(): boolean {
    if (this.fase !== 'jogando') return false;
    this.fase = 'fim';
    for (const j of this.jogadores.values()) {
      j.cancelar?.();
      j.cancelar = null;
      j.etapa = 'fim';
    }
    for (const j of this.jogadores.values()) this.mostrar(j);
    this.atualizarDono(true);
    return true;
  }

  // ---------- entrada e perfil ----------

  entrar(conexao: Conexao, token: unknown): { ok: true; jogador: Jogador } | { ok: false; codigo: string; texto: string } {
    const existente = typeof token === 'string'
      ? [...this.jogadores.values()].find((j) => j.token === token)
      : undefined;
    if (existente) {
      existente.conexao?.fechar('substituida');
      existente.conexao = conexao;
      conexao.enviar({ t: 'bemvindo', token: existente.token, codigo: this.codigo });
      if (this.fase === 'jogando') this.precarregar(existente);
      this.mostrar(existente);
      this.atualizarDono();
      return { ok: true, jogador: existente };
    }
    if (this.fase === 'preparo') {
      return { ok: false, codigo: 'fechada', texto: 'O lobby ainda não abriu. Aguarde um instante.' };
    }
    if (this.fase !== 'lobby') {
      return { ok: false, codigo: 'iniciado', texto: 'O jogo já começou. Não dá mais para entrar nesta partida.' };
    }
    if (this.jogadores.size >= MAX_JOGADORES) {
      const abandonado = [...this.jogadores.values()].find((j) => !j.pronto && !j.conexao);
      if (!abandonado) return { ok: false, codigo: 'cheia', texto: `A sala está cheia (${MAX_JOGADORES} jogadores).` };
      this.jogadores.delete(abandonado.id);
    }
    const id = randomBytes(6).toString('hex');
    const jogador: Jogador = {
      ...novoCompetidor(id, this.proximaChegada++),
      token: randomBytes(24).toString('base64url'),
      nome: '',
      boneco: sortearBoneco(),
      pronto: false,
      conexao,
      etapa: 'lobby',
      enviadaEm: null,
      ultima: null,
      querMirar: false,
      filaImagens: [],
      cancelar: null,
    };
    this.jogadores.set(id, jogador);
    conexao.enviar({ t: 'bemvindo', token: jogador.token, codigo: this.codigo });
    this.mostrar(jogador);
    this.atualizarDono();
    return { ok: true, jogador };
  }

  desconectar(j: Jogador, conexao: Conexao): void {
    if (j.conexao !== conexao) return;
    j.conexao = null;
    this.atualizarDono();
  }

  atualizarPerfil(j: Jogador, nome: unknown, boneco: unknown, pronto: boolean): void {
    if (this.fase !== 'lobby') return;
    const config = validarBoneco(boneco);
    if (config) j.boneco = config;
    const limpo = limparNome(nome);
    j.nome = limpo;
    if (!limpo) j.pronto = false;
    if (pronto || j.pronto) {
      if (!limpo) {
        j.conexao?.enviar({ t: 'aviso', tipo: 'erro', texto: 'Escreva um nome com 1 a 16 caracteres.' });
      } else {
        j.nome = this.nomeUnico(limpo, j);
        j.pronto = true;
      }
    }
    if (pronto) this.mostrar(j);
    this.atualizarDono();
  }

  private nomeUnico(nome: string, dono: Jogador): string {
    const usados = new Set([...this.jogadores.values()]
      .filter((j) => j !== dono && j.nome)
      .map((j) => j.nome.toLocaleLowerCase('pt-BR')));
    if (!usados.has(nome.toLocaleLowerCase('pt-BR'))) return nome;
    for (let n = 2; ; n++) {
      const sufixo = ` ${n}`;
      const candidato = [...nome].slice(0, MAX_NOME - sufixo.length).join('').trimEnd() + sufixo;
      if (!usados.has(candidato.toLocaleLowerCase('pt-BR'))) return candidato;
    }
  }

  // ---------- jogo ----------

  responder(j: Jogador, n: unknown, opcao: unknown): void {
    if (this.fase !== 'jogando' || j.etapa !== 'pergunta' || j.enviadaEm === null) return;
    const letra = LETRAS.find((l) => l === opcao);
    if (!letra || n !== j.respondidas + 1) return;
    const pergunta = this.perguntas[j.respondidas];
    const acertou = letra === pergunta.certa;
    registrarResposta(j, acertou, this.relogio.agora() - j.enviadaEm, this.perguntas.length);
    j.enviadaEm = null;
    j.ultima = { escolhida: letra, certa: pergunta.certa };
    j.filaImagens = this.imagensDepoisDe(j.respondidas);
    if (!j.temFlecha) j.querMirar = false;
    if (acertou && j.sequencia > 0 && j.sequencia % 3 === 0) {
      this.evento(`${j.nome} acertou ${j.sequencia} seguidas`);
    }
    if (terminou(j, this.perguntas.length)) this.evento(`${j.nome} terminou`);
    j.etapa = 'feedback';
    this.mostrar(j);
    this.agendar(j, this.tempos.feedbackMs, () => this.avancar(j));
    this.atualizarDono();
  }

  escolher(j: Jogador, escolha: unknown): void {
    if (this.fase !== 'jogando' || j.etapa !== 'poder') return;
    if (escolha !== 'escudo' && escolha !== 'flecha' && escolha !== 'nenhum') return;
    if (!escolherPoder(j, escolha as Poder)) return;
    if (escolha === 'escudo') this.evento(`${j.nome} pegou um escudo`);
    // Quem pega a flecha já pode escolher o alvo (ou guardar).
    if (escolha === 'flecha') j.querMirar = true;
    this.avancar(j);
    this.atualizarDono();
  }

  /** Pede a tela de alvo: agora, se estiver entre perguntas; senão, logo após responder. */
  mirar(j: Jogador): void {
    if (this.fase !== 'jogando' || !j.temFlecha) return;
    if (j.etapa === 'pergunta') {
      j.querMirar = !j.querMirar;
      this.enviarEu(j);
    } else if (j.etapa === 'feedback' || j.etapa === 'imagem' || j.etapa === 'poder') {
      j.cancelar?.();
      j.cancelar = null;
      j.querMirar = true;
      this.avancar(j);
    }
  }

  guardarFlecha(j: Jogador): void {
    if (this.fase !== 'jogando' || j.etapa !== 'mirar') return;
    this.avancar(j);
  }

  flechar(j: Jogador, alvoId: unknown): void {
    if (this.fase !== 'jogando') return;
    if (j.etapa === 'pergunta' || j.etapa === 'terminou' || j.etapa === 'lobby') return;
    const alvo = typeof alvoId === 'string' ? this.jogadores.get(alvoId) : undefined;
    if (!alvo) return;
    const resultado = usarFlecha(j, alvo, this.perguntas.length);
    if (!resultado.ok) {
      j.conexao?.enviar({
        t: 'aviso', tipo: 'erro', flechaOk: false,
        texto: `${TEXTO_MOTIVO[resultado.motivo]}${j.temFlecha ? ' A flecha continua com você.' : ''}`,
      });
      if (j.etapa === 'mirar') this.mostrar(j);
      return;
    }
    j.querMirar = false;
    this.evento(`Flecha de ${j.nome} acertou ${alvo.nome}`);
    j.conexao?.enviar({ t: 'aviso', tipo: 'bom', flechaOk: true, alvo: alvo.id, texto: `Você acertou ${alvo.nome}!` });
    alvo.conexao?.enviar({ t: 'aviso', tipo: 'atingido', texto: `Você foi atingido por ${j.nome}: -100` });
    this.enviarEu(alvo);
    if (j.etapa === 'mirar') this.avancar(j);
    else this.enviarEu(j);
    this.atualizarDono();
  }

  pular(j: Jogador, ordem: unknown): void {
    if (this.fase !== 'jogando' || j.etapa !== 'imagem' || ordem !== j.filaImagens[0]) return;
    this.fimDaImagem(j);
  }

  private fimDaImagem(j: Jogador): void {
    j.cancelar?.();
    j.cancelar = null;
    j.filaImagens.shift();
    this.avancar(j);
  }

  private imagensDepoisDe(n: number): number[] {
    return this.posicoes.flatMap((posicao, i) => (posicao === n ? [i] : []));
  }

  private agendar(j: Jogador, ms: number, fn: () => void): void {
    j.cancelar?.();
    j.cancelar = this.relogio.agendar(ms, () => {
      j.cancelar = null;
      fn();
    });
  }

  /** Decide a próxima tela do jogador depois de feedback, poder, flecha ou imagem. */
  private avancar(j: Jogador): void {
    j.cancelar?.();
    j.cancelar = null;
    if (j.querMirar && j.temFlecha) {
      j.querMirar = false;
      j.etapa = 'mirar';
    } else if (j.poderPendente) {
      j.etapa = 'poder';
    } else if (j.filaImagens.length > 0) {
      j.etapa = 'imagem';
    } else if (terminou(j, this.perguntas.length)) {
      j.etapa = 'terminou';
    } else {
      j.etapa = 'pergunta';
      j.enviadaEm = null;
    }
    this.mostrar(j);
    if (j.etapa === 'terminou') {
      this.atualizarDono();
      this.conferirFim();
    }
  }

  private conferirFim(): void {
    if (this.fase === 'jogando' && [...this.jogadores.values()].every((j) => j.etapa === 'terminou')) {
      this.encerrar();
    }
  }

  // ---------- visões ----------

  private precarregar(j: Jogador): void {
    if (this.imagens.length) {
      j.conexao?.enviar({ t: 'precarregar', urls: this.imagens.map((i) => this.urlImagem(i)) });
    }
  }

  private urlImagem(imagem: Imagem): string {
    return `/img/${this.codigo}/${imagem.arquivo}`;
  }

  private eu(j: Jogador) {
    return {
      id: j.id, nome: j.nome, boneco: j.boneco, pronto: j.pronto, pontos: j.pontos, tempoMs: j.tempoMs,
      sequencia: j.sequencia, escudo: j.escudo, temFlecha: j.temFlecha, querMirar: j.querMirar,
      respondidas: j.respondidas,
    };
  }

  private enviarEu(j: Jogador): void {
    j.conexao?.enviar({ t: 'eu', eu: this.eu(j) });
  }

  private posicaoDe(j: Jogador): number {
    return ranking([...this.jogadores.values()]).indexOf(j) + 1;
  }

  private alvos(j: Jogador) {
    return ranking([...this.jogadores.values()])
      .filter((a) => a !== j && !terminou(a, this.perguntas.length))
      .map((a) => ({
        id: a.id, nome: a.nome, boneco: a.boneco, pontos: a.pontos,
        motivo: motivoAlvoInvalido(j, a, this.perguntas.length),
      }));
  }

  /** Envia a tela atual. É aqui que o relógio da pergunta e o da imagem começam. */
  private mostrar(j: Jogador): void {
    const conexao = j.conexao;
    if (!conexao) return;
    const enviar = (tela: string, extra: object = {}) =>
      conexao.enviar({ t: 'tela', tela, tema: this.tema, eu: this.eu(j), ...extra });
    const total = this.perguntas.length;
    // A resposta correta só entra na visão de feedback, depois de respondida.
    const publica = (indice: number) => {
      const p = this.perguntas[indice];
      return { n: indice + 1, total, texto: p.texto, opcoes: p.opcoes };
    };
    switch (j.etapa) {
      case 'lobby':
        enviar('lobby');
        break;
      case 'pergunta':
        j.enviadaEm ??= this.relogio.agora();
        enviar('pergunta', { pergunta: publica(j.respondidas) });
        break;
      case 'feedback':
        enviar('feedback', { pergunta: publica(j.respondidas - 1), ...j.ultima });
        break;
      case 'poder':
        enviar('poder');
        break;
      case 'mirar':
        enviar('mirar', { alvos: this.alvos(j) });
        break;
      case 'imagem': {
        const indice = j.filaImagens[0];
        enviar('imagem', {
          imagem: { ordem: indice, url: this.urlImagem(this.imagens[indice]), ms: this.tempos.imagemMs },
        });
        this.agendar(j, this.tempos.imagemMs, () => this.fimDaImagem(j));
        break;
      }
      case 'terminou':
      case 'fim':
        enviar(j.etapa, { posicao: this.posicaoDe(j), total: this.jogadores.size });
        break;
    }
  }

  private evento(texto: string): void {
    this.eventos.push({ id: this.proximoEvento++, texto });
    if (this.eventos.length > MAX_EVENTOS) this.eventos.shift();
  }

  private visaoDono() {
    const todos = [...this.jogadores.values()];
    const ordenados = this.fase === 'jogando' || this.fase === 'fim' ? ranking(todos) : todos;
    return {
      t: 'sala',
      fase: this.fase,
      tema: this.tema,
      codigo: this.codigo,
      url: this.url,
      resumo: this.resumo(),
      jogadores: ordenados.map((j) => ({
        id: j.id, nome: j.nome, boneco: j.boneco, pronto: j.pronto, conectado: j.conexao !== null,
        pontos: j.pontos, tempoMs: j.tempoMs, respondidas: j.respondidas, escudo: j.escudo,
        terminou: this.perguntas.length > 0 && terminou(j, this.perguntas.length),
      })),
      eventos: this.eventos,
    };
  }

  /** Agrupa as mudanças: no máximo uma atualização do painel a cada intervalo. */
  private atualizarDono(imediato = false): void {
    if (imediato) {
      this.cancelarPainel?.();
      this.cancelarPainel = null;
      this.enviarPainel();
    } else if (!this.cancelarPainel) {
      this.cancelarPainel = this.relogio.agendar(INTERVALO_PAINEL_MS, () => {
        this.cancelarPainel = null;
        this.enviarPainel();
      });
    }
  }

  private enviarPainel(): void {
    const visao = this.visaoDono();
    for (const d of this.donos) d.enviar(visao);
    if (this.fase !== 'jogando') return;
    // Posição provisória e lista de alvos acompanham o placar.
    for (const j of this.jogadores.values()) {
      if (j.etapa === 'terminou') {
        j.conexao?.enviar({ t: 'posicao', posicao: this.posicaoDe(j), total: this.jogadores.size });
      } else if (j.etapa === 'mirar') {
        j.conexao?.enviar({ t: 'alvos', alvos: this.alvos(j) });
      }
    }
  }
}
