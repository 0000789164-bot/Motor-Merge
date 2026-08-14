# Motor Merge

Protótipo de jogo 2D inspirado em *Fruit Merge/Suika*, trocando frutas por peças de motor.

## v0.1 — objetivo

A primeira versão prioriza uma coisa: **o loop de jogar → soltar → juntar → pontuar → tentar de novo**.

### Como jogar

1. Abra `index.html` em um navegador moderno.
2. Clique em **JOGAR**.
3. Mova o mouse/toque para escolher onde a peça vai cair.
4. Clique/toque novamente para soltar.
5. Junte duas peças iguais para criar a próxima.
6. Monte o **Bloco do Motor** para vencer ou sobreviva até o tempo acabar.

### Controles

- Mouse/toque: posicionar e soltar peça.
- `Espaço`: soltar a peça.
- `P` ou `Esc`: pausar/continuar.

## Estrutura

```text
Motor-Merge/
├── index.html
├── css/
│   └── style.css
├── js/
│   └── game.js
└── README.md
```

## Stack

- HTML5
- CSS3
- JavaScript vanilla
- Matter.js 0.19.0 via CDN

## Próximos passos possíveis

A arquitetura deixa espaço para adicionar, sem reescrever o núcleo:

- peças/arte real em PNG ou SVG;
- sons e feedback visual;
- combos e multiplicadores;
- tela inicial e seleção de modos;
- leaderboard;
- multiplayer com uma cesta por jogador;
- sincronização de estado via WebSocket/WebRTC;
- salas privadas;
- balanceamento da tabela de peças.

## Observação

A v0.1 ainda usa emojis como representação visual provisória. Eles ficam isolados no catálogo `PIECES` de `js/game.js`, para facilitar a troca por sprites posteriormente.
