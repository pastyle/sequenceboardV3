# Board3D

Tabuleiro flutuante da partida, em Three.js. Recebe as mesmas props de `components/Board.tsx`.

```tsx
import { Board3D } from './components/board3d';

<Board3D
  board={board} currentPlayer={player} selectedCard={card} previewCard={preview}
  lastMove={game?.lastMove} winningCells={winningCells} onCellClick={onCellClick}
  vista={vista}
  insets={{ top: 100, bottom: 160, left: 32, right: 32 }}
/>
```

- **Tamanho**: ocupa o elemento pai, que precisa ter altura. O melhor é a tela toda, atrás da interface, com `insets` dizendo quantos pixels a interface ocupa de cada lado. Assim o raio e a torre voando não são cortados.
- **`vista`**: `'3d'` ou `'cima'`. Trocar o valor gira o tabuleiro. Sem ela, celular em pé abre de cima.
- **Fundo**: o componente é transparente. O fundo da página, a grade e as formas flutuando são da tela.
- **`lastMove`**: passe o objeto inteiro. A remoção dramática só acontece com `type: 'remove'` na casa que perdeu a torre.
- **`onRemoval({ row, col, team, x, y })`**: avisa o começo da remoção, para a faixa "JÁ ERA" e a peça rindo, que são da interface. `REMOVAL_MS` traz a duração.
- **`describeCell`**: texto de cada casa para leitores de tela em outros idiomas.
- **`cardFace(code)`, `SHAPES`, `TEAM_STYLE`**: tradução das cartas e cores, para a mão e o placar ficarem iguais ao tabuleiro.
- O desenho das casas segue as medidas de `ui/PieceFace.tsx`, que é o das peças da mão. Se mudar um, mude o outro em `theme.ts`.
- A página precisa carregar a Poppins 900 itálica. Os números são redesenhados quando ela chega.

O Three.js só é baixado quando o tabuleiro aparece. Parado, ele não redesenha. Sem WebGL, aparece um tabuleiro simples que funciona igual.

## Demonstração

`npm run dev` e abra `/src/components/board3d/demo/index.html`. Usa dados falsos, não liga ao Firebase e não entra na versão publicada. Com `?semwebgl` ou `?calmo` no fim do endereço, mostra o tabuleiro reserva ou o modo com animações reduzidas.
