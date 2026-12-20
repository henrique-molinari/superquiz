// Tela do dono e telão.

import { TEMAS, TEMA_PADRAO, aplicarTema, coresDoTema } from './temas.js';
import { h, icone, avatar, atualizarAvatar, conectar, formatarTempo } from './comum.js';

const CHAVE = 'superquiz:host';
const app = document.getElementById('app');
const faixa = document.getElementById('conexao');

let sessao = lerSessao();
let conexao = null;
let sala = null;
let telaAtual = '';
let vista = null;
let enviando = false;
let retorno = { erros: null, mensagem: '' };

function lerSessao() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE));
    return s?.codigo && s?.segredo ? s : null;
  } catch {
    return null;
  }
}

function telaInicial(mensagem = '', pedirSenha = false) {
  conexao?.encerrar();
  conexao = null;
  sala = null;
  telaAtual = '';
  faixa.hidden = true;
  aplicarTema(TEMA_PADRAO);
  const criar = h('button', { class: 'botao grande', id: 'criar', onclick: () => criarSessao(senha?.value) }, 'Criar sessão');
  // O campo só aparece quando o servidor pede senha.
  const senha = pedirSenha && h('input', {
    type: 'password', id: 'senha', class: 'senha', placeholder: 'Senha do dono', 'aria-label': 'Senha do dono',
    autocomplete: 'current-password', onkeydown: (e) => { if (e.key === 'Enter') criarSessao(senha.value); },
  });
  const passo = (n, titulo, texto) => h('li', {},
    h('span', { class: 'passo-n' }, n), h('div', {}, h('strong', {}, titulo), h('span', {}, texto)));
  app.replaceChildren(h('section', { class: 'cartao inicio' },
    h('h1', { class: 'logo' }, 'SuperQuiz'),
    h('p', { class: 'lema' }, 'Quiz ao vivo: o telão mostra o ranking e cada jogador responde pelo celular.'),
    h('ol', { class: 'passos' },
      passo('1', 'Monte a sala', 'Envie sua planilha de perguntas.'),
      passo('2', 'Chame a turma', 'Todos entram lendo o QR code, até 30 jogadores.'),
      passo('3', 'Jogue', 'Acertou? 100 pontos. Três seguidos dão um poder.')),
    mensagem && h('p', { class: 'alerta' }, mensagem),
    senha,
    criar,
    h('p', { class: 'dica' }, 'Abra esta tela no computador ligado ao telão.')));
  if (senha) senha.focus();
}

async function criarSessao(senha) {
  try {
    const r = await fetch('/api/sessoes', senha
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ senha }) }
      : { method: 'POST' });
    const corpo = await r.json();
    if (!r.ok) return telaInicial(corpo.erro, r.status === 401 || r.status === 429);
    sessao = corpo;
    localStorage.setItem(CHAVE, JSON.stringify(sessao));
    retorno = { erros: null, mensagem: '' };
    abrirConexao();
  } catch {
    telaInicial('Não foi possível falar com o servidor.');
  }
}

function descartarSessao(mensagem) {
  localStorage.removeItem(CHAVE);
  sessao = null;
  telaInicial(mensagem);
}

function abrirConexao() {
  conexao?.encerrar();
  conexao = conectar({
    ola: () => ({ t: 'host', codigo: sessao.codigo, segredo: sessao.segredo }),
    aoMudar: (aberta) => { faixa.hidden = aberta; },
    aoReceber: (m) => {
      if (m.t === 'sala') { sala = m; desenhar(); }
      else if (m.t === 'erro') descartarSessao('A sessão anterior não existe mais. Crie outra.');
      else if (m.t === 'fim-conexao') descartarSessao('A sessão foi encerrada por inatividade.');
    },
  });
}

function desenhar() {
  const fase = sala.fase === 'preparo' ? 'preparo' : sala.fase;
  if (fase !== telaAtual) {
    telaAtual = fase;
    vista = { preparo: telaPreparo, lobby: telaLobby, jogando: telaJogo, fim: telaFim }[fase]();
  }
  vista();
  aplicarTema(sala.tema);
}

/** Botões de paleta; a escolha vai para o servidor, que repassa aos celulares. */
function seletorDeTema() {
  const botoes = Object.entries(TEMAS).map(([id, [nome]]) => {
    const botao = h('button', {
      type: 'button', class: 'tema', 'data-tema': id, title: nome, 'aria-label': `Paleta ${nome}`,
      onclick: () => conexao.enviar({ t: 'tema', tema: id }),
    });
    botao.style.background = coresDoTema(id)?.['--fundo'] ?? '#2b2f6b';
    return botao;
  });
  const nome = h('span', { class: 'tema-nome' });
  return {
    no: h('div', { class: 'temas' }, botoes, nome),
    atualizar() {
      for (const b of botoes) b.setAttribute('aria-pressed', String(b.dataset.tema === sala.tema));
      nome.textContent = TEMAS[sala.tema][0];
    },
  };
}

// ---------- preparo ----------

async function enviarArquivos(rota, entrada) {
  if (!entrada.files.length || enviando) return;
  const form = new FormData();
  for (const arquivo of entrada.files) form.append('arquivo', arquivo);
  enviando = true;
  retorno = { erros: null, mensagem: 'Enviando…' };
  vista();
  try {
    const r = await fetch(`/api/sessoes/${sessao.codigo}/${rota}`, {
      method: 'POST', headers: { 'x-segredo': sessao.segredo }, body: form,
    });
    const corpo = await r.json();
    if (corpo.resumo) sala.resumo = corpo.resumo;
    retorno = { erros: corpo.erros ?? null, mensagem: r.ok ? '' : corpo.erro ?? 'A planilha tem erros; nada foi importado.' };
  } catch {
    retorno = { erros: null, mensagem: 'Falha ao enviar o arquivo.' };
  }
  enviando = false;
  entrada.value = '';
  if (telaAtual === 'preparo') vista();
}

function telaPreparo() {
  const resumo = h('p', { id: 'resumo', class: 'resumo' });
  const mensagem = h('p', { class: 'alerta', id: 'mensagem' });
  const erros = h('div', { id: 'erros' });
  const abrir = h('button', { class: 'botao grande', id: 'abrir-lobby', onclick: () => conexao.enviar({ t: 'abrirLobby' }) },
    'Abrir lobby');
  const planilha = h('input', {
    type: 'file', id: 'planilha', accept: '.xlsx,.csv',
    onchange: () => enviarArquivos('planilha', planilha),
  });
  const imagens = h('input', {
    type: 'file', id: 'imagens', accept: '.png,.jpg,.jpeg,.webp,.gif', multiple: true,
    onchange: () => enviarArquivos('imagens', imagens),
  });
  const temas = seletorDeTema();
  const etapa = (n, titulo, ...corpo) => h('section', { class: 'etapa' },
    h('span', { class: 'passo-n' }, n), h('div', { class: 'etapa-corpo' }, h('h2', {}, titulo), ...corpo));
  const zona = (entrada, titulo, dica) => h('label', { class: 'zona' },
    entrada, h('strong', {}, titulo), h('span', {}, dica));
  app.replaceChildren(h('section', { class: 'cartao preparo' },
    h('h1', { class: 'logo' }, 'SuperQuiz'),
    h('p', { class: 'lema' }, 'Prepare a sala em poucos passos.'),
    etapa('1', 'Baixe o modelo',
      h('p', { class: 'dica' }, 'Preencha com suas perguntas e respostas.'),
      h('div', { class: 'linha-botoes' },
        h('a', { class: 'botao secundario', href: '/modelos/modelo_perguntas.xlsx', download: true }, 'Modelo .xlsx'),
        h('a', { class: 'botao secundario', href: '/modelos/modelo_perguntas.csv', download: true }, 'Modelo .csv'))),
    etapa('2', 'Envie as perguntas',
      zona(planilha, 'Escolher planilha', '.xlsx ou .csv, até 1 MB'),
      resumo, mensagem, erros),
    etapa('3', 'Imagens (opcional)',
      zona(imagens, 'Escolher imagens', 'Até 30 de 3 MB. "03-nome.png" aparece depois da pergunta 3.')),
    etapa('4', 'Cores da sala', temas.no),
    abrir));

  return () => {
    temas.atualizar();
    const { perguntas, imagens: total } = sala.resumo;
    resumo.textContent = perguntas ? `${perguntas} perguntas, ${total} imagens.` : `Nenhuma pergunta carregada. ${total} imagens.`;
    mensagem.textContent = retorno.mensagem;
    abrir.disabled = enviando || !perguntas;
    erros.replaceChildren(...(retorno.erros ? [h('table', { class: 'erros' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Linha'), h('th', {}, 'Coluna'), h('th', {}, 'Problema'))),
      h('tbody', {}, retorno.erros.map((e) =>
        h('tr', {}, h('td', {}, e.linha || '-'), h('td', {}, e.coluna || '-'), h('td', {}, e.mensagem)))))] : []));
  };
}

// ---------- listas com reaproveitamento de nós ----------

function lista(contentor, criar, atualizar) {
  const nos = new Map();
  return (itens) => {
    const vistos = new Set();
    itens.forEach((item, i) => {
      vistos.add(item.id);
      let no = nos.get(item.id);
      if (!no) {
        no = criar(item);
        nos.set(item.id, no);
      }
      atualizar(no, item, i);
      if (contentor.children[i] !== no) contentor.insertBefore(no, contentor.children[i] ?? null);
    });
    for (const [id, no] of nos) {
      if (!vistos.has(id)) {
        no.remove();
        nos.delete(id);
      }
    }
  };
}

// ---------- lobby ----------

function telaLobby() {
  const grade = h('ul', { class: 'grade', id: 'jogadores' });
  const contagem = h('h2', { id: 'contagem' });
  const iniciar = h('button', { class: 'botao grande', id: 'iniciar', onclick: () => conexao.enviar({ t: 'iniciar' }) },
    'Iniciar');
  const temas = seletorDeTema();
  app.replaceChildren(h('div', { class: 'lobby' },
    h('aside', { class: 'cartao convite' },
      h('h1', { class: 'logo' }, 'SuperQuiz'),
      h('p', {}, 'Aponte a câmera do celular'),
      h('img', { class: 'qr', id: 'qr', src: `/qr/${sala.codigo}`, alt: 'QR code para entrar' }),
      h('p', { class: 'codigo', id: 'codigo' }, sala.codigo),
      h('p', { class: 'url', id: 'url' }, sala.url),
      iniciar,
      temas.no),
    h('section', { class: 'plateia' }, contagem, grade)));

  const atualizar = lista(grade,
    () => h('li', { class: 'jogador' }, avatar(null), h('strong'), h('small')),
    (no, j) => {
      atualizarAvatar(no.children[0], j.boneco);
      no.children[1].textContent = j.nome || '…';
      no.children[2].textContent = !j.conectado ? 'desconectado' : j.pronto ? 'pronto' : 'escolhendo';
      no.className = `jogador ${j.pronto ? 'pronto' : ''} ${j.conectado ? '' : 'ausente'}`;
    });

  return () => {
    temas.atualizar();
    atualizar(sala.jogadores);
    const prontos = sala.jogadores.filter((j) => j.pronto).length;
    contagem.textContent = sala.jogadores.length
      ? `${sala.jogadores.length} na sala, ${prontos} prontos`
      : 'Esperando jogadores…';
    grade.dataset.cheia = sala.jogadores.length > 15 ? 'sim' : 'nao';
    iniciar.disabled = prontos === 0;
  };
}

// ---------- jogo ----------

function telaJogo() {
  const placar = h('ol', { class: 'placar', id: 'placar' });
  const feed = h('ul', { class: 'feed', id: 'feed' });
  const situacao = h('p', { class: 'situacao' });
  let confirmando = null;
  const encerrar = h('button', {
    class: 'botao perigo', id: 'encerrar',
    onclick: () => {
      if (confirmando) {
        clearTimeout(confirmando);
        conexao.enviar({ t: 'encerrar' });
        return;
      }
      encerrar.textContent = 'Clique de novo para encerrar';
      confirmando = setTimeout(() => {
        confirmando = null;
        encerrar.textContent = 'Encerrar jogo';
      }, 4000);
    },
  }, 'Encerrar jogo');
  app.replaceChildren(h('div', { class: 'jogo' },
    h('header', {}, h('h1', { class: 'logo' }, 'SuperQuiz'), situacao, encerrar),
    placar,
    h('aside', { class: 'cartao' }, h('h2', {}, 'Acontecendo agora'), feed)));

  const atualizar = lista(placar,
    () => h('li', { class: 'linha' },
      h('span', { class: 'posicao' }), avatar(null), h('span', { class: 'nome' }),
      h('span', { class: 'barra' }, h('span')), h('span', { class: 'selo', title: 'Com escudo' }, icone('escudo')),
      h('span', { class: 'pontos' })),
    (no, j, i) => {
      const [posicao, boneco, nome, barra, selo, pontos] = no.children;
      posicao.textContent = `${i + 1}º`;
      atualizarAvatar(boneco, j.boneco);
      nome.textContent = j.nome;
      barra.firstChild.style.width = `${(100 * j.respondidas) / sala.resumo.perguntas}%`;
      selo.style.visibility = j.escudo > 0 ? 'visible' : 'hidden';
      pontos.textContent = j.pontos;
      no.classList.toggle('terminou', j.terminou);
      no.classList.toggle('ausente', !j.conectado);
    });

  return () => {
    atualizar(sala.jogadores);
    placar.dataset.muitos = sala.jogadores.length > 10 ? 'sim' : 'nao';
    const prontos = sala.jogadores.filter((j) => j.terminou).length;
    situacao.textContent = `${prontos} de ${sala.jogadores.length} terminaram`;
    feed.replaceChildren(...[...sala.eventos].reverse().map((e) => h('li', {}, e.texto)));
  };
}

// ---------- fim ----------

function telaFim() {
  const podio = h('div', { class: 'podio', id: 'podio' });
  const demais = h('ol', { class: 'demais', id: 'demais', start: '4' });
  app.replaceChildren(h('div', { class: sala.jogadores.length > 9 ? 'fim muitos' : 'fim' },
    h('h1', {}, 'Ranking final'),
    podio, demais,
    h('button', { class: 'botao secundario', id: 'nova', onclick: () => descartarSessao('') }, 'Nova sessão')));

  return () => {
    // Ordem visual: 2º, 1º, 3º.
    podio.replaceChildren(...[1, 0, 2].filter((i) => sala.jogadores[i]).map((i) => {
      const j = sala.jogadores[i];
      return h('div', { class: `degrau lugar${i + 1}` },
        avatar(j.boneco, 'grande'),
        h('strong', {}, j.nome),
        h('span', { class: 'pontos' }, `${j.pontos} pontos`),
        h('span', {}, formatarTempo(j.tempoMs)),
        h('div', { class: 'bloco' }, `${i + 1}º`));
    }));
    demais.replaceChildren(...sala.jogadores.slice(3).map((j, i) => h('li', {},
      h('span', { class: 'posicao' }, `${i + 4}º`),
      avatar(j.boneco),
      h('span', { class: 'nome' }, j.nome),
      h('span', { class: 'pontos' }, `${j.pontos} pontos`),
      h('span', { class: 'tempo' }, formatarTempo(j.tempoMs)))));
  };
}

if (sessao) {
  app.replaceChildren(h('p', { class: 'carregando' }, 'Retomando a sessão…'));
  abrirConexao();
} else {
  telaInicial();
}
