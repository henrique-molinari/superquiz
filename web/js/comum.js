// Utilidades de tela e conexão. Texto sempre entra como nó de texto, nunca como HTML.

import { criarBoneco } from './boneco.js';

/** h('button', { class: 'x', onclick }, 'texto', outroNo) */
export function h(etiqueta, atributos = {}, ...filhos) {
  const no = document.createElement(etiqueta);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === false || valor === null || valor === undefined) continue;
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.flat().filter((f) => f !== false && f !== null && f !== undefined)
    .map((f) => (f instanceof Node ? f : document.createTextNode(String(f)))));
  return no;
}

/** Logotipo do jogo (imagem estática do próprio servidor). */
export function logo() {
  return h('h1', { class: 'logo' }, h('img', { src: '/img/nome.png', alt: 'SuperQuiz' }));
}

const ICONES = {
  escudo: 'M12 2 L21 5 V12 C21 17 17 21 12 23 C7 21 3 17 3 12 V5 Z',
  flecha: 'M3 21 L5 15 L7 17 L15 9 L12 6 L22 2 L18 12 L15 9 M15 9 L7 17 L9 19 Z',
};

export function icone(nome) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icone icone-${nome}`);
  svg.setAttribute('aria-hidden', 'true');
  const caminho = document.createElementNS(NS, 'path');
  caminho.setAttribute('d', ICONES[nome]);
  svg.append(caminho);
  return svg;
}

/** Contêiner de boneco que só redesenha quando a configuração muda. */
export function avatar(config, classe = '') {
  const no = h('div', { class: `avatar ${classe}` });
  atualizarAvatar(no, config);
  return no;
}

export function atualizarAvatar(no, config) {
  const chave = JSON.stringify(config);
  if (no.dataset.chave === chave) return;
  no.dataset.chave = chave;
  no.replaceChildren(criarBoneco(config));
}

export function formatarTempo(ms) {
  const segundos = ms / 1000;
  const texto = (v) => v.toFixed(1).replace('.', ',');
  if (segundos < 60) return `${texto(segundos)} s`;
  const minutos = Math.floor(segundos / 60);
  return `${minutos} min ${texto(segundos - minutos * 60).padStart(4, '0')} s`;
}

/**
 * WebSocket que se reconecta sozinho.
 * `ola()` devolve a mensagem de identificação enviada a cada conexão.
 */
export function conectar({ ola, aoReceber, aoMudar }) {
  let ws = null;
  let tentativas = 0;
  let timer = null;
  let parado = false;
  let escondidoDesde = 0;

  function abrir() {
    clearTimeout(timer);
    if (parado) return;
    const atual = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = atual;
    atual.onopen = () => {
      tentativas = 0;
      aoMudar(true);
      atual.send(JSON.stringify(ola()));
    };
    atual.onmessage = (evento) => {
      if (ws !== atual) return;
      const mensagem = JSON.parse(evento.data);
      if (mensagem.t === 'fim-conexao') parado = true;
      aoReceber(mensagem);
    };
    atual.onclose = () => {
      if (ws !== atual || parado) return;
      aoMudar(false);
      timer = setTimeout(abrir, Math.min(500 * 2 ** tentativas++, 3000));
    };
  }

  function refazer() {
    const antigo = ws;
    ws = null;
    antigo?.close();
    abrir();
  }

  // Celulares suspendem a aba: ao voltar, a conexão antiga pode estar morta.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) escondidoDesde = Date.now();
    else if (!parado && (ws?.readyState !== WebSocket.OPEN || Date.now() - escondidoDesde > 5000)) refazer();
  });
  window.addEventListener('online', refazer);

  abrir();
  return {
    enviar(mensagem) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(mensagem));
      return true;
    },
    encerrar() {
      parado = true;
      clearTimeout(timer);
      ws?.close();
    },
    refazer,
  };
}
