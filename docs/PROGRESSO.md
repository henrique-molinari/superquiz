# Progresso do superQuis

Para retomar: todas as fases estão concluídas; restam os passos manuais e o que não foi verificado.

## FASES

- [x] F0 ambiente e leitura
- [x] F1 regras puras e parser
- [x] F2 servidor, WebSocket, sessões e segurança
- [x] F3 telas (telão, celular, boneco)
- [x] F4 carga e reconexão
- [x] F5 documentação e prova de ponta a ponta

## ITENS DE PRONTO

| Item | Estado | Prova |
|---|---|---|
| P1 ambiente | OK | seção AMBIENTE |
| P2 projeto | OK no Windows e Linux; macOS não verificado | clone limpo + `npm ci`, `npm test`, `npm start` |
| P3 planilha | OK | `backend/test/planilha.test.ts` |
| P4 sessão, lobby, QR | OK | `backend/test/servidor.test.ts`; QR decodificado em `backend/test/e2e/partida.ts` |
| P5 personalização e boneco | OK | `web/js/boneco.js`, `backend/test/telas.test.ts`, `docs/capturas/` |
| P6 regras | OK | `backend/test/regras.test.ts` |
| P7 imagens | OK | 3 s medidos no servidor (teste) e no navegador (2996 ms) |
| P8 painel | OK | teste de frequência e `docs/capturas/07-painel.png` |
| P9 ranking | OK | `docs/capturas/09-podio.png` e `10-final-celular.png` |
| P10 poderes | OK | testes de servidor e partida no navegador |
| P11 reconexão | OK | testes de servidor e partida no navegador |
| P12 segurança | OK | bloco "segurança" dos testes; `npm audit` sem achados |
| P13 carga | OK em loopback; Wi-Fi não verificado | `npm run carga` (números abaixo) |
| P14 ponta a ponta e documentação | OK | `npm run test:e2e`, `npm test` (60 testes) |

## AMBIENTE

- Windows 11 Pro 10.0.26300; i5-11400H, 12 threads, 32 GB
- Node v24.19.0 (LTS), npm 11.17.0, Git 2.53.0
- Navegadores: Chrome 158, Edge 158, Chromium 159 do Playwright 1.65
- Microsoft Excel instalado (usado para conferir os modelos)
- Git configurado (user.name e user.email preenchidos)

## CARGA (10/12/2026)

Servidor em processo separado, clientes na mesma máquina por 127.0.0.1, 20 perguntas, `FEEDBACK_MS=1500`.

| Jogadores | Respostas | Erros | p50 | p95 | p99 | máx | Ranking |
|---|---|---|---|---|---|---|---|
| 30 | 600 | 0 | 0,5 ms | 0,7 ms | 1,0 ms | 1,3 ms | igual ao esperado |
| 40 | 800 | 0 | 0,4 ms | 0,6 ms | 0,9 ms | 1,3 ms | igual ao esperado |

Escudos e flechas usados nas duas rodadas, incluindo tentativas recusadas contra escudo (17 e 22 recusas).
As respostas são escalonadas (30 ms entre jogadores) para o ranking esperado ser exato.

## DECISÕES

| O quê | Por quê |
|---|---|
| Raiz do projeto é a pasta `superQuis`; o kit original ficou em `SuperQuis-kit/`, fora do git, assim como as regras locais e `referencias/` (via `.git/info/exclude`) | É a pasta aberta; o LEIAME do kit pede esses itens fora do git |
| TypeScript executado direto pelo Node (remoção de tipos), `tsc` só confere | Sem etapa de build; `npm start` igual em qualquer sistema |
| Testes com `node:test` | Sem dependência a mais |
| `read-excel-file` para ler; modelo .xlsx escrito com `fflate` | `write-excel-file` trazia aviso no `npm audit` |
| Planilha lida em thread isolada (192 MB, 8 s) e descompactação limitada a 20 MB | Um .xlsx de 1,7 KB com célula em XFD1048576 derrubava o processo |
| CSV fora de UTF-8 é recusado com orientação | Adivinhar a codificação trocaria acentos em silêncio |
| Imagens guardadas em memória, nome aleatório | Sem caminho em disco vindo do usuário; somem com a sessão |
| Servidor envia a "tela atual" inteira a cada mudança | Reconexão é só reenviar a tela |
| Boneco descrito como árvore e montado com `createElementNS` | Mesma função no celular e no telão, testável no Node, sem innerHTML |
| Perguntas na mesma ordem para todos, opções na ordem da planilha | A especificação não pede embaralhar |
| "Ordem de chegada" = ordem de entrada na sessão | É definida para todos, inclusive quem não terminou |
| Tempo conta desde o primeiro envio da pergunta, mesmo com queda | Impede zerar o relógio recarregando a página |
| Botão "Usar flecha" pausa o avanço; durante a pergunta, agenda para depois dela | A tela de certa/errada dura 1,5 s, pouco para mirar |
| Sem escolha de poder após a última pergunta; quem termina perde a flecha | Não há "entre perguntas" depois da última |
| Sem sons, sem animação de pódio e sem Dockerfile | Ordem de corte do orçamento |
| Paleta por sessão, escolhida pelo dono: 18 pastéis mais o visual original; guardada no servidor e travada ao iniciar | Pedido posterior ao prompt 1. Lista fixa permite testar o contraste de todas |
| Código separado em `backend/` e `web/`, com um só `package.json` na raiz; o servidor importa de `web/js/` as listas de boneco e de paletas | Pedido do dono. As listas precisam ser carregadas pelo navegador e validadas no servidor; duplicá-las deixaria divergir |
| Commits sem linhas de coautoria | Regra do projeto |

Demais regras de borda em `docs/REGRAS.md`.

Senha do dono (`SENHA_DONO`), opcional na rede local e necessária na internet: verificada em `backend/test/senha.test.ts` e no navegador.

## PASSOS MANUAIS

1. Liberar o Node no firewall do Windows (comando no README).
2. Testar com um celular de verdade na rede do evento antes de usar: ler o QR, entrar e responder. Redes de escola ou empresa podem bloquear a comunicação entre aparelhos.

## NÃO VERIFICADO

| O quê | Como verificar |
|---|---|
| Celulares físicos (iPhone e Android), leitura do QR pela câmera | Passo manual 2 |
| 30 aparelhos reais no Wi-Fi do evento | Ensaio com o maior número possível de pessoas |
| macOS | `npm install && npm test && npm start` |
| Safari (iOS e macOS) e Firefox | Jogar uma partida curta em cada um |
| Acesso pela internet com `PUBLIC_URL` (hospedagem ou túnel, HTTPS/wss) | Publicar e jogar uma partida |
| Publicação no Render (build, início, `RENDER_EXTERNAL_URL`, desempenho com 30) | Seguir o README e fazer um ensaio |
| Legibilidade no projetor real, à distância | Abrir o telão no local; as capturas são de 1600x900 |
| Partida longa (200 perguntas) e sessão de várias horas | A expiração de 4 h foi testada com relógio simulado |
