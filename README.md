<div align="center">

<img src="docs/design/logo-superquiz.png" alt="Logo do SuperQuiz" width="320">

<img src="docs/design/nome-superquiz.png" alt="SuperQuiz" width="460">

**Quiz multijogador em tempo real para telão e celular.**

<a href="https://superquiz.guaxim.com/host"><img src="https://img.shields.io/badge/%E2%96%B6%20Acessar%20o%20projeto%20hospedado-superquiz.guaxim.com-0a8bff?style=for-the-badge" alt="Acessar o projeto hospedado"></a>

![Node.js](https://img.shields.io/badge/Node.js-22.18%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-tempo%20real-35e0e8)
![Licença](https://img.shields.io/badge/licen%C3%A7a-todos%20os%20direitos%20reservados-red)

[Visão geral](#visão-geral) · [Como rodar](#como-rodar) · [Configuração](#configuração) · [Planilha](#formato-da-planilha) · [Testes](#testes) · [Segurança](#segurança) · [Licença](#licença)

</div>

---

## Visão geral

O SuperQuiz transforma uma planilha de perguntas em um jogo ao vivo. O telão mostra o QR code e o ranking; cada pessoa joga pelo próprio celular, no seu ritmo. Foi dimensionado para 30 jogadores (o limite é 40 por sessão).

- **Servidor como autoridade:** resposta correta, pontos, poderes e ranking existem só no servidor.
- **Poderes:** a cada 3 acertos seguidos, escudo ou flecha.
- **Sala personalizável:** paletas pastéis, imagens entre as perguntas e bonecos montados pelos jogadores.
- **Sem dependência externa:** nada de CDN, tudo é servido localmente.

![Lobby no telão](docs/capturas/01-lobby.png)![Lobby no telão](docs/capturas/01-lobby.png)

## Requisitos

- Node.js 22.18 ou mais novo (testado com o 24.19 LTS).
- Um computador ligado ao telão e celulares na **mesma rede Wi-Fi**.

## Como rodar

```bash
npm install
npm start
```

O terminal mostra dois endereços:

- **Telão:** `http://localhost:3000/host`, aberto no próprio computador.
- **Celulares:** `http://IP-DA-REDE:3000`, que é o que vai no QR.

## Passo a passo do dono

1. Abra `http://localhost:3000/host` e clique em **Criar sessão**.
2. Baixe o modelo (`.xlsx` ou `.csv`), escreva as perguntas e envie o arquivo. Se houver erro, a tela lista linha e coluna e nada é importado.
3. Se quiser, envie imagens para os intervalos e escolha a cor da sala: o visual original ou uma paleta pastel (rosa, vermelho, laranja, amarelo, verde, azul, roxo e outras). A cor vale para o telão e os celulares e pode ser trocada até o jogo começar.
4. Clique em **Abrir lobby**. Os jogadores apontam a câmera para o QR, montam o boneco, escrevem o nome e tocam em **Pronto**.
5. Clique em **Iniciar**. Depois disso ninguém novo entra; quem cair pode voltar.
6. O jogo termina quando todos terminarem. Se alguém tiver desistido, clique duas vezes em **Encerrar jogo**.

Antes do evento, faça um teste com um celular na rede que vai ser usada.

## Rede e firewall

- **Firewall do Windows:** na primeira execução o Windows pergunta se o Node.js pode receber conexões. Marque a rede em uso (privada ou pública) e permita. Se a pergunta não aparecer, rode em um PowerShell como administrador:
  ```powershell
  New-NetFirewallRule -DisplayName "SuperQuiz" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
  ```
- **Redes de escola, empresa ou convidados** costumam impedir que um aparelho enxergue o outro. Se o celular não abrir a página, use um roteador próprio ou o ponto de acesso de um celular.
- **IP errado no QR** (VPN, várias placas de rede): defina `PUBLIC_URL`.

## Configuração

Copie `.env.example` para `.env`. Todas as variáveis são opcionais.

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | 3000 | Porta HTTP |
| `HOST` | 0.0.0.0 | Interface em que o servidor escuta |
| `PUBLIC_URL` | IP da rede local | Endereço colocado no QR, por exemplo `https://quiz.exemplo.com` |
| `FEEDBACK_MS` | 1500 | Tempo da tela de certa/errada |
| `IMAGEM_MS` | 6000 | Tempo de cada imagem |
| `SENHA_DONO` | vazio | Senha para criar sessões; defina sempre que publicar na internet |

## Publicar no Render (plano gratuito)

Esse modo ainda não foi testado no Render. Faça um ensaio antes do evento.

1. Envie o projeto para um repositório **privado** no GitHub.
2. Em [render.com](https://render.com), entre com a conta do GitHub e escolha **New > Web Service**.
3. Selecione o repositório e preencha:

   | Campo | Valor |
   |---|---|
   | Language | Node |
   | Region | Virginia (não há região na América do Sul) |
   | Build Command | `npm ci --omit=dev` |
   | Start Command | `npm start` |
   | Plano | **Free** |

4. Em **Environment Variables**, crie `SENHA_DONO` com uma senha sua. Porta, endereço do QR e versão do Node já são resolvidos sozinhos.
5. Clique em **Deploy web service**. Quando terminar, abra `https://NOME-DO-SERVICO.onrender.com/host`.

Não cadastre cartão: sem forma de pagamento, o Render suspende o serviço ao passar dos limites em vez de cobrar.

No dia do evento: abra o `/host` alguns minutos antes (o serviço dorme após 15 minutos sem uso) e não publique nada novo durante o jogo, porque reiniciar apaga a partida. Tenha o notebook na rede local como plano B.

## Formato da planilha

Quatro linhas por pergunta, uma por opção:

| PERGUNTA | OPCAO | TEXTO | RESPOSTA |
|---|---|---|---|
| Qual é a capital do Brasil? | A | Rio de Janeiro | ERRADA |
| | B | Brasília | CERTA |
| | C | São Paulo | ERRADA |
| | D | Salvador | ERRADA |

- O texto da pergunta vai na primeira linha dela; `PERGUNTA` vazia continua a de cima.
- Exatamente 4 opções (A a D) e exatamente 1 `CERTA`.
- De 1 a 200 perguntas; pergunta com até 300 caracteres e opção com até 120.
- `.xlsx` ou `.csv` (vírgula ou ponto e vírgula, em UTF-8, com ou sem BOM), até 1 MB.
- Maiúsculas e espaços nas pontas não importam.
- Nada é calculado: um texto como `=1+1` aparece como está. Em uma célula do Excel que seja uma fórmula de verdade, vale o resultado que o Excel salvou.
- No Excel, salve o CSV como **CSV UTF-8**.

## Imagens

PNG, JPG, WEBP ou GIF, até 3 MB cada, no máximo 30. O nome começando com número define a posição: `03-festa.png` aparece depois da pergunta 3. Sem número, as imagens se distribuem por igual. Cada envio substitui o conjunto anterior.

## Regras

100 pontos por acerto, desempate pelo menor tempo de resposta, escudo e flecha a cada 3 acertos seguidos. Detalhes em [docs/REGRAS.md](docs/REGRAS.md).

## Limitações

- Tudo fica em memória: **reiniciar o servidor apaga as sessões e a partida em andamento**. Sessão parada por 4 horas é apagada.
- Sem `SENHA_DONO`, qualquer pessoa que abra `/host` cria a sua sessão (no máximo 50). Com a senha, há limite de 10 erros por minuto, somados entre todos. Os comandos de cada sessão exigem o segredo guardado no navegador de quem a criou.
- A sessão do dono fica no navegador: limpar os dados do site faz perder o controle da partida.
- O nome e o boneco só mudam antes do início.

## Testes

```bash
npm test            # regras, planilha, servidor, segurança e telas
npm run typecheck
npm run carga       # 30 e depois 40 jogadores simulados
npx playwright install chromium
npm run test:e2e    # dono e 3 jogadores em navegador; atualiza docs/capturas/
```

## Organização

```
backend/src/       servidor: regras, planilha, sessão, HTTP e WebSocket
backend/test/      testes (inclusive os do front e a partida no navegador)
backend/scripts/   carga e geração dos modelos
web/               front-end: telas, estilo, modelos de planilha

backend/src/regras.ts      regras puras (pontos, poderes, ranking)
backend/src/planilha.ts    leitura e validação
backend/src/sessao.ts      fluxo do jogo
backend/src/app.ts         HTTP, upload, QR e WebSocket
web/js/boneco.js           desenho do boneco, usado no celular e no telão
```

Licenças das dependências em [docs/LICENCAS_TERCEIROS.md](docs/LICENCAS_TERCEIROS.md).

## Segurança

Para reportar uma vulnerabilidade, leia a [política de segurança](SECURITY.md). Não abra issue pública.

## Licença

**Copyright © 2026 Guaxim. Todos os direitos reservados.**

O SuperQuiz é de propriedade da Guaxim, e todos os direitos são exercidos por **Henrique Molinari** e **João Augusto de Freitas**. Este projeto **não é software livre nem de código aberto**.

- **Permitido:** usar o site publicado para jogar e criar suas sessões, e ler o código apenas para consulta pessoal.
- **Proibido, sem autorização por escrito:** copiar, recriar ou republicar o código, a ideia, a interface ou o funcionamento; criar obras derivadas; usar o nome, o logotipo ou o design para fins comerciais; usar o conteúdo para treinar sistemas de inteligência artificial.

O texto completo está em [LICENSE](LICENSE).
