// Tela do jogador (celular). O servidor decide a tela; aqui só se desenha.

import { aplicarTema } from './temas.js';
import { h, icone, avatar, atualizarAvatar, conectar, formatarTempo } from './comum.js';
import { CORES, CHAPEUS, LUVAS, ROSTOS, CAMISAS, sortearBoneco } from './boneco-opcoes.js';

const app = document.getElementById('app');
const topo = document.getElementById('topo');
const faixa = document.getElementById('conexao');
const avisos = document.getElementById('avisos');

const codigo = (location.pathname.split('/')[2] ?? '').toUpperCase();
const CHAVE = `superquiz:j:${codigo}`;

let conexao = null;
let eu = null;
let tela = '';
let lobby = null;
let repetir = null;
let atualizarPosicao = null;
let atualizarAlvos = null;

function mostrarEntradaDeCodigo(mensagem = '') {
  const campo = h('input', {
    id: 'campo-codigo', maxlength: '5', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'ABC23',
  });
  app.replaceChildren(h('form', {
    class: 'cartao inicio',
    onsubmit: (e) => {
      e.preventDefault();
      const v = campo.value.trim().toUpperCase();
      if (v) location.href = `/j/${encodeURIComponent(v)}`;
    },
  },
  h('h1', { class: 'logo' }, 'SuperQuiz'),
  mensagem && h('p', { class: 'alerta', id: 'mensagem' }, mensagem),
  h('label', { class: 'campo' }, 'Código que aparece no telão', campo),
  h('button', { class: 'botao grande' }, 'Entrar')));
}

function aviso(texto, tipo) {
  const no = h('div', { class: `aviso ${tipo}` }, texto);
  avisos.append(no);
  setTimeout(() => no.remove(), tipo === 'atingido' ? 5000 : 3500);
}

// ---------- cabeçalho ----------

function desenharTopo() {
  const visivel = eu && !['lobby', 'terminou', 'fim'].includes(tela);
  topo.hidden = !visivel;
  if (!visivel) return;
  const podeMirar = eu.temFlecha && tela !== 'mirar';
  topo.replaceChildren(...[
    avatar(eu.boneco, 'mini'),
    h('div', { class: 'quem' }, h('strong', {}, eu.nome), h('span', { id: 'meus-pontos' }, `${eu.pontos} pontos`)),
    eu.escudo > 0 && h('span', { class: 'escudo', id: 'meu-escudo' }, icone('escudo'),
      `${eu.escudo} ${eu.escudo === 1 ? 'pergunta' : 'perguntas'}`),
    podeMirar && h('button', {
      class: `botao flecha ${eu.querMirar ? 'armada' : ''}`, id: 'usar-flecha',
      onclick: () => conexao.enviar({ t: 'mirar' }),
    }, icone('flecha'), tela === 'pergunta' ? (eu.querMirar ? 'Mirar após responder ✓' : 'Mirar após responder') : 'Usar flecha'),
  ].filter(Boolean));
}

// ---------- personalização ----------

const ABAS = [
  ['cor', 'Cor', null],
  ['chapeu', 'Chapéu', CHAPEUS],
  ['rosto', 'Rosto', ROSTOS],
  ['camisa', 'Camiseta', CAMISAS],
  ['luvas', 'Luvas', LUVAS],
];

function criarLobby() {
  const boneco = { ...eu.boneco };
  let aba = 'cor';
  let adiado = null;
  const previa = avatar(boneco, 'previa');
  const nome = h('input', {
    id: 'nome', maxlength: '16', autocomplete: 'nickname', placeholder: 'Seu nome', value: eu.nome,
    oninput: () => enviarPerfil(),
  });
  const estado = h('p', { id: 'estado', class: 'estado' });
  const opcoes = h('div', { class: 'opcoes-boneco' });
  const abas = h('div', { class: 'abas', role: 'tablist' });

  function enviarPerfil() {
    clearTimeout(adiado);
    adiado = setTimeout(() => conexao.enviar({ t: 'perfil', nome: nome.value, boneco }), 300);
  }

  function mudar(parte, valor) {
    boneco[parte] = valor;
    atualizarAvatar(previa, boneco);
    desenharOpcoes();
    enviarPerfil();
  }

  function desenharOpcoes() {
    abas.replaceChildren(...ABAS.map(([id, rotulo]) => h('button', {
      type: 'button', class: id === aba ? 'ativa' : '', 'data-aba': id,
      onclick: () => { aba = id; desenharOpcoes(); },
    }, rotulo)));
    if (aba === 'cor') {
      const livre = h('input', { type: 'color', id: 'cor-livre', value: boneco.cor, onchange: () => mudar('cor', livre.value) });
      opcoes.replaceChildren(
        ...CORES.map((cor) => {
          const botao = h('button', {
            type: 'button', class: `cor ${cor === boneco.cor ? 'ativa' : ''}`, 'data-cor': cor, 'aria-label': `Cor ${cor}`,
            onclick: () => mudar('cor', cor),
          });
          botao.style.background = cor;
          return botao;
        }),
        h('label', { class: 'cor-livre' }, 'Outra', livre));
      return;
    }
    const lista = ABAS.find(([id]) => id === aba)[2];
    opcoes.replaceChildren(...Object.entries(lista).map(([valor, rotulo]) => h('button', {
      type: 'button', class: `opcao-boneco ${boneco[aba] === valor ? 'ativa' : ''}`, 'data-valor': valor,
      onclick: () => mudar(aba, valor),
    }, avatar({ ...boneco, [aba]: valor }), h('span', {}, rotulo))));
  }

  const formulario = h('form', {
    class: 'lobby-celular',
    onsubmit: (e) => {
      e.preventDefault();
      clearTimeout(adiado);
      if (!nome.value.trim()) {
        aviso('Escreva seu nome.', 'erro');
        nome.focus();
        return;
      }
      nome.blur();
      conexao.enviar({ t: 'pronto', nome: nome.value, boneco });
    },
  },
  h('div', { class: 'fixo' },
    previa,
    h('div', { class: 'identidade' },
      h('label', { class: 'campo' }, 'Nome', nome),
      h('button', {
        type: 'button', class: 'botao secundario', id: 'sortear',
        onclick: () => {
          Object.assign(boneco, sortearBoneco());
          atualizarAvatar(previa, boneco);
          desenharOpcoes();
          enviarPerfil();
        },
      }, 'Sortear'))),
  abas, opcoes,
  h('div', { class: 'rodape' }, estado, h('button', { class: 'botao grande', id: 'pronto' }, 'Pronto')));

  desenharOpcoes();
  app.replaceChildren(formulario);

  return () => {
    // O servidor pode ajustar nomes repetidos.
    if (eu.pronto && document.activeElement !== nome) nome.value = eu.nome;
    estado.textContent = eu.pronto
      ? 'Tudo certo! Aguarde o início. Você ainda pode mudar o boneco.'
      : 'Monte seu boneco e toque em Pronto.';
  };
}

// ---------- telas do jogo ----------

function telaPergunta(m, resultado) {
  const { pergunta } = m;
  const botoes = Object.entries(pergunta.opcoes).map(([letra, texto]) => {
    let classe = 'opcao';
    if (resultado) {
      if (letra === m.certa) classe += ' certa';
      else if (letra === m.escolhida) classe += ' errada';
    }
    return h('button', {
      type: 'button', class: classe, 'data-letra': letra, disabled: resultado,
      onclick: (e) => {
        if (!conexao.enviar({ t: 'responder', n: pergunta.n, opcao: letra })) return;
        for (const b of app.querySelectorAll('.opcao')) b.disabled = true;
        e.currentTarget.classList.add('escolhida');
      },
    }, h('span', { class: 'letra' }, letra), h('span', {}, texto));
  });
  const acertou = resultado && m.escolhida === m.certa;
  app.replaceChildren(h('section', { class: 'pergunta' },
    h('p', { class: 'progresso' }, `Pergunta ${pergunta.n} de ${pergunta.total}`),
    h('h2', { id: 'enunciado' }, pergunta.texto),
    h('div', { class: 'opcoes' }, botoes),
    resultado && h('p', { id: 'resultado', class: `resultado ${acertou ? 'bom' : 'ruim'}` },
      acertou ? 'Certa! +100' : `Errada. A certa é a ${m.certa}.`)));
}

function telaPoder() {
  const escolher = (escolha) => () => conexao.enviar({ t: 'poder', escolha });
  app.replaceChildren(h('section', { class: 'cartao poder' },
    h('h2', {}, '3 acertos seguidos!'),
    h('p', {}, 'Escolha um poder:'),
    h('button', { class: 'botao grande', id: 'poder-escudo', onclick: escolher('escudo') },
      icone('escudo'), 'Escudo', h('small', {}, 'Ninguém te atinge nas próximas 2 perguntas')),
    h('button', { class: 'botao grande', id: 'poder-flecha', onclick: escolher('flecha'), disabled: eu.temFlecha },
      icone('flecha'), 'Flecha', h('small', {}, eu.temFlecha ? 'Você já tem uma na mão' : 'Tira 100 pontos de outro jogador')),
    h('button', { class: 'botao secundario', id: 'poder-nenhum', onclick: escolher('nenhum') }, 'Agora não')));
}

const MOTIVOS = { escudo: 'com escudo', pontos: 'menos de 100 pontos' };

function telaMirar(m) {
  const lista = h('div', { class: 'alvos' });
  atualizarAlvos = (alvos) => {
    lista.replaceChildren(...(alvos.length ? alvos.map((a) => h('button', {
      class: 'alvo', 'data-nome': a.nome, disabled: Boolean(a.motivo),
      onclick: () => conexao.enviar({ t: 'flechar', alvo: a.id }),
    }, avatar(a.boneco, 'mini'), h('strong', {}, a.nome),
    h('span', {}, a.motivo ? MOTIVOS[a.motivo] ?? '' : `${a.pontos} pontos`)))
      : [h('p', {}, 'Ninguém mais está jogando.')]));
  };
  atualizarAlvos(m.alvos);
  app.replaceChildren(h('section', { class: 'cartao mirar' },
    h('h2', {}, 'Em quem vai a flecha?'),
    lista,
    h('button', { class: 'botao secundario', id: 'guardar', onclick: () => conexao.enviar({ t: 'guardar' }) },
      'Guardar flecha e continuar')));
}

function telaImagem(m) {
  const barra = h('span');
  barra.style.animationDuration = `${m.imagem.ms}ms`;
  app.replaceChildren(h('section', { class: 'imagem' },
    h('img', { id: 'imagem', src: m.imagem.url, alt: 'Imagem do intervalo' }),
    h('div', { class: 'contagem' }, barra),
    h('button', { class: 'botao grande', id: 'pular', onclick: () => conexao.enviar({ t: 'pular', ordem: m.imagem.ordem }) },
      'Pular')));
}

function telaResultado(m, final) {
  const posicao = h('p', { class: 'posicao-final', id: 'posicao' });
  atualizarPosicao = (p, total) => { posicao.textContent = `${p}º de ${total}`; };
  atualizarPosicao(m.posicao, m.total);
  app.replaceChildren(h('section', { class: 'cartao final' },
    h('h2', {}, final ? 'Fim de jogo!' : 'Terminou, aguarde'),
    avatar(eu.boneco, 'grande'),
    h('strong', {}, eu.nome),
    h('p', {}, final ? 'Sua posição' : 'Posição provisória'),
    posicao,
    h('p', { id: 'meu-placar' }, `${eu.pontos} pontos em ${formatarTempo(eu.tempoMs)}`)));
}

function desenharTela(m) {
  eu = m.eu;
  const anterior = tela;
  tela = m.tela;
  atualizarPosicao = null;
  atualizarAlvos = null;
  if (tela === 'lobby') {
    if (anterior !== 'lobby' || !lobby) lobby = criarLobby();
    lobby();
  } else {
    lobby = null;
    if (tela === 'pergunta') telaPergunta(m, false);
    else if (tela === 'feedback') telaPergunta(m, true);
    else if (tela === 'poder') telaPoder();
    else if (tela === 'mirar') telaMirar(m);
    else if (tela === 'imagem') telaImagem(m);
    else telaResultado(m, tela === 'fim');
    window.scrollTo(0, 0);
  }
  desenharTopo();
}

function mensagemDeParada(texto) {
  conexao.encerrar();
  tela = '';
  topo.hidden = true;
  faixa.hidden = true;
  app.replaceChildren(h('section', { class: 'cartao inicio' },
    h('h1', { class: 'logo' }, 'SuperQuiz'),
    h('p', { class: 'alerta', id: 'mensagem' }, texto),
    h('a', { class: 'botao secundario', href: '/j' }, 'Digitar outro código')));
}

function receber(m) {
  switch (m.t) {
    case 'bemvindo':
      clearTimeout(repetir);
      try { localStorage.setItem(CHAVE, m.token); } catch { /* navegação privada */ }
      break;
    case 'tela':
      aplicarTema(m.tema);
      desenharTela(m);
      break;
    case 'tema':
      aplicarTema(m.tema);
      break;
    case 'eu':
      eu = m.eu;
      desenharTopo();
      break;
    case 'aviso':
      aviso(m.texto, m.tipo);
      if (m.tipo === 'atingido') navigator.vibrate?.(300);
      break;
    case 'alvos':
      atualizarAlvos?.(m.alvos);
      break;
    case 'posicao':
      atualizarPosicao?.(m.posicao, m.total);
      break;
    case 'precarregar':
      for (const url of m.urls) new Image().src = url;
      break;
    case 'erro':
      if (m.codigo === 'fechada') {
        app.replaceChildren(h('p', { class: 'carregando', id: 'mensagem' }, m.texto));
        repetir = setTimeout(() => conexao.refazer(), 3000);
      } else {
        mensagemDeParada(m.texto);
      }
      break;
    case 'fim-conexao':
      mensagemDeParada(m.motivo === 'substituida'
        ? 'Este jogador foi aberto em outra aba ou aparelho.'
        : 'A sessão foi encerrada.');
      break;
  }
}

if (!/^[A-Z0-9]{5}$/.test(codigo)) {
  mostrarEntradaDeCodigo(codigo ? 'Código inválido. Ele tem 5 caracteres.' : '');
} else {
  app.replaceChildren(h('p', { class: 'carregando' }, 'Entrando…'));
  conexao = conectar({
    ola: () => ({ t: 'entrar', codigo, token: localStorage.getItem(CHAVE) ?? undefined }),
    aoReceber: receber,
    aoMudar: (aberta) => { faixa.hidden = aberta; },
  });
}
