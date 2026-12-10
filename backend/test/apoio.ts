// Cliente de teste: fala com o servidor como o navegador falaria.

import WebSocket from 'ws';
import { criarApp } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { gerarCsv } from '../src/modelos.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Mensagem = Record<string, any>;

export const CONFIG_TESTE: Config = {
  porta: 0, host: '127.0.0.1', publicUrl: null, senhaDono: null, feedbackMs: 40, imagemMs: 3000,
};

export async function subirServidor(config: Partial<Config> = {}) {
  const criado = await criarApp({ config: { ...CONFIG_TESTE, ...config } });
  await criado.app.listen({ port: 0, host: '127.0.0.1' });
  const porta = (criado.app.server.address() as { port: number }).port;
  return { ...criado, base: `http://127.0.0.1:${porta}` };
}

export class Cliente {
  mensagens: Mensagem[] = [];
  brutas: string[] = [];
  fechado: { codigo: number } | null = null;
  token = '';
  private lidas = 0;
  private avisar: (() => void)[] = [];
  readonly ws: WebSocket;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (dados) => {
      this.brutas.push(String(dados));
      const m = JSON.parse(String(dados)) as Mensagem;
      if (m.t === 'bemvindo') this.token = m.token;
      this.mensagens.push(m);
      this.acordar();
    });
    ws.on('close', (codigo) => {
      this.fechado = { codigo };
      this.acordar();
    });
  }

  static async abrir(base: string): Promise<Cliente> {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const cliente = new Cliente(ws);
    await new Promise((ok, falha) => { ws.once('open', ok); ws.once('error', falha); });
    return cliente;
  }

  private acordar() {
    for (const f of this.avisar.splice(0)) f();
  }

  enviar(m: Mensagem) {
    this.ws.send(JSON.stringify(m));
  }

  /** Próxima mensagem (ainda não consumida) que satisfaz o teste. */
  async esperar(teste: (m: Mensagem) => boolean, prazoMs = 5000): Promise<Mensagem> {
    const limite = Date.now() + prazoMs;
    for (;;) {
      while (this.lidas < this.mensagens.length) {
        const m = this.mensagens[this.lidas++];
        if (teste(m)) return m;
      }
      const resta = limite - Date.now();
      if (resta <= 0 || this.fechado) {
        throw new Error(`Mensagem esperada não chegou. Últimas: ${this.brutas.slice(-3).join(' | ').slice(0, 600)}`);
      }
      await new Promise<void>((ok) => {
        const timer = setTimeout(ok, resta);
        this.avisar.push(() => { clearTimeout(timer); ok(); });
      });
    }
  }

  tela(nome: string, prazoMs?: number) {
    return this.esperar((m) => m.t === 'tela' && m.tela === nome, prazoMs);
  }

  ultima(t: string): Mensagem | undefined {
    return this.mensagens.findLast((m) => m.t === t);
  }

  async fechar() {
    if (this.fechado) return;
    this.ws.close();
    while (!this.fechado) await new Promise<void>((ok) => this.avisar.push(ok));
  }
}

/** `certas[i]` é o índice (0 a 3) da opção certa da pergunta i. */
export function planilhaDe(certas: number[]): Buffer {
  const linhas = [['PERGUNTA', 'OPCAO', 'TEXTO', 'RESPOSTA']];
  certas.forEach((certa, p) => {
    for (let o = 0; o < 4; o++) {
      linhas.push([o === 0 ? `Pergunta número ${p + 1}?` : '', 'ABCD'[o], `Opção ${'ABCD'[o]} da ${p + 1}`,
        o === certa ? 'CERTA' : 'ERRADA']);
    }
  });
  return gerarCsv(linhas);
}

export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpDLQAAAABJRU5ErkJggg==', 'base64');

export async function criarSessao(base: string) {
  const r = await fetch(`${base}/api/sessoes`, { method: 'POST' });
  return await r.json() as { codigo: string; segredo: string };
}

export async function enviarArquivos(
  base: string, sessao: { codigo: string; segredo: string }, rota: 'planilha' | 'imagens',
  arquivos: { nome: string; dados: Buffer }[],
) {
  const form = new FormData();
  for (const a of arquivos) form.append('arquivo', new Blob([new Uint8Array(a.dados)]), a.nome);
  const r = await fetch(`${base}/api/sessoes/${sessao.codigo}/${rota}`, {
    method: 'POST', headers: { 'x-segredo': sessao.segredo }, body: form,
  });
  return { status: r.status, corpo: await r.json() as Mensagem };
}

export const BONECO = { cor: '#3d8bfd', chapeu: 'bone', luvas: 'brancas', rosto: 'feliz', camisa: 'listras' };

/** Sessão com lobby aberto, dono conectado. */
export async function abrirPartida(base: string, certas: number[], imagens: { nome: string; dados: Buffer }[] = []) {
  const sessao = await criarSessao(base);
  await enviarArquivos(base, sessao, 'planilha', [{ nome: 'p.csv', dados: planilhaDe(certas) }]);
  if (imagens.length) await enviarArquivos(base, sessao, 'imagens', imagens);
  const dono = await Cliente.abrir(base);
  dono.enviar({ t: 'host', ...sessao });
  await dono.esperar((m) => m.t === 'sala');
  dono.enviar({ t: 'abrirLobby' });
  await dono.esperar((m) => m.t === 'sala' && m.fase === 'lobby');
  return { sessao, dono };
}

export async function entrar(base: string, codigo: string, nome: string, token?: string): Promise<Cliente> {
  const c = await Cliente.abrir(base);
  c.enviar({ t: 'entrar', codigo, token });
  await c.tela('lobby');
  c.enviar({ t: 'pronto', nome, boneco: BONECO });
  await c.esperar((m) => m.t === 'tela' && m.eu.pronto);
  return c;
}

export const LETRA = ['A', 'B', 'C', 'D'];
