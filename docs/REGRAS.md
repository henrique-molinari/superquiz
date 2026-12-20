# Regras do SuperQuiz

Toda a pontuação, os poderes e o ranking são calculados no servidor.

## Pontos, tempo e ranking

- Cada resposta certa vale **100 pontos**.
- O tempo do jogador é a soma dos tempos de resposta, medidos pelo servidor entre o envio da pergunta e a chegada da resposta. Imagens, telas de poder, escolha de alvo e a tela de certa/errada não contam.
- Ordem: mais pontos; no empate, menor tempo; persistindo, quem entrou primeiro na sessão.

## Fluxo

- Cada jogador avança no próprio ritmo, sem cronômetro por pergunta.
- A resposta é definitiva ao tocar. A opção certa só é enviada ao celular depois da resposta.
- Depois de cada resposta, nesta ordem: certa/errada (1,5 s), escolha de poder (se houver), imagens daquela posição, próxima pergunta.

## Poderes

- A cada **3 acertos seguidos** aparece a escolha entre Escudo, Flecha ou "Agora não". Escolher ou recusar zera a sequência; errar também.
- **Escudo:** o jogador não pode ser atingido enquanto responde as 2 próximas perguntas. Pegar outro renova para 2 (não acumula).
- **Flecha:** uso único, no máximo uma na mão. Tira 100 pontos de outro jogador que ainda esteja jogando, sem escudo e com pelo menos 100 pontos. A pontuação nunca fica abaixo de 0.
- O servidor confere tudo no instante do disparo. Se falhar, a flecha não é gasta e o jogador é avisado.

## Regras de borda

| Situação | O que acontece |
|---|---|
| Jogador que já terminou | Não pode ser atingido: o resultado dele não muda depois de pronto. |
| 3 acertos que se completam na última pergunta | Não há escolha de poder, pois não há "próxima pergunta". |
| Terminar com flecha na mão | A flecha é descartada. Quem terminou não atira. |
| Quando usar a flecha | Ao escolhê-la, a tela de alvo abre na hora (dá para guardar). Depois, o botão "Usar flecha" interrompe a tela entre perguntas. Tocado durante uma pergunta, abre a tela de alvo logo após a resposta. |
| Flecha disparada em quem está lendo uma pergunta | Vale. O aviso aparece sem interromper a pergunta. |
| Queda com a pergunta na tela | Na volta aparece a mesma pergunta; o tempo conta desde o primeiro envio (recarregar a página não zera o relógio). |
| Queda entre perguntas | A próxima pergunta só é enviada, e o tempo só começa, quando o jogador volta. |
| Queda durante uma imagem | O jogo segue; se a imagem ainda não tinha sido mostrada, ela aparece na volta. |
| Jogador que não volta | O jogo não termina sozinho: o dono encerra. Ele entra no ranking com o que fez. |
| Dono encerra antes do fim | Vale o placar daquele instante. Como o desempate é pelo menor tempo, quem respondeu menos perguntas pode ficar à frente de quem tem os mesmos pontos. |
| Nome repetido | Recebe um número no fim ("Ana 2"). |
| No "Iniciar", jogador sem "Pronto" | Se está conectado, joga com o nome digitado ou "Jogador N". Se saiu, é removido. |
| Mesmo jogador em duas abas | A última aberta assume; a anterior é desligada. |
| Imagem com prefixo maior que o total | Aparece depois da última pergunta. `00-` aparece antes da primeira. |
