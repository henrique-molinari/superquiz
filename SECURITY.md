# Política de segurança

## Versões com suporte

Recebe correções de segurança apenas a versão mais recente, na branch `main`.

| Versão | Suporte |
|---|---|
| `main` (última) | Sim |
| Anteriores | Não |

## Como reportar uma vulnerabilidade

**Não abra uma issue pública** para falhas de segurança.

Use o relato privado do GitHub: aba **Security** do repositório, depois **Report a vulnerability**. Descreva:

- o que acontece e qual o impacto;
- os passos para reproduzir;
- a versão ou o commit afetado;
- se possível, uma sugestão de correção.

## O que esperar

- Confirmação do recebimento em até 7 dias.
- Avaliação e plano de correção em até 30 dias.
- Crédito a quem reportou, se desejado, depois da correção publicada.

Peço que a falha não seja divulgada antes da correção e que os testes sejam feitos só em instâncias próprias, sem acessar dados de terceiros nem degradar a versão hospedada.

## Escopo

Dentro do escopo: o servidor (HTTP e WebSocket), a leitura de planilhas e imagens, a autorização do dono da sessão e a exposição indevida da resposta certa ou de dados de outros jogadores.

Fora do escopo: ataques de força bruta ou negação de serviço volumétrico, engenharia social e falhas em dependências já sem correção publicada (acompanhadas em [docs/LICENCAS_TERCEIROS.md](docs/LICENCAS_TERCEIROS.md)).

## Medidas já adotadas

- O servidor é a autoridade: a resposta certa só chega ao celular depois de o jogador responder.
- Todo texto de jogadores, planilhas ou rede entra na tela com `textContent`, nunca `innerHTML`.
- Planilhas e imagens são tratados como dados, com limites de tamanho e leitura isolada.
- Limite de tentativas de senha e segredo por sessão para os comandos do dono.
- Nenhum recurso externo: tudo é servido localmente, sem CDN.
