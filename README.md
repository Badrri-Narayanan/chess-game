# Chess vs AI

A browser chess game built with [Phaser 4](https://phaser.io) and [chess.js](https://github.com/jhlywa/chess.js). It works on phones, tablets and desktops.

**Play:** https://badrri-narayanan.github.io/chess-game/

## Features

- Play against an AI at three levels (Easy, Medium, Hard)
- Board themes (including black & white) and piece sets, or your own colours
- Undo, hints and coach tips while you play
- Game review after each game: move grades, accuracy, an evaluation graph and better-move arrows
- History of your last 100 games and statistics, saved in your browser
- Banners for checkmate, resignation and draws
- Installable app (PWA) that also works offline

## Run locally

ES modules need to be served over HTTP, so opening `index.html` directly won't work:

```bash
python3 -m http.server 8780
```

Then open http://localhost:8780/.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page layout |
| `css/styles.css` | Styles, including the responsive layout |
| `js/main.js` | Starts the app |
| `js/vendor.js` | Loads Phaser and chess.js from a CDN |
| `js/game.js` | Game flow: moves, AI turns, undo, game over, review mode |
| `js/scene.js` | Draws the board with Phaser |
| `js/ui.js` | Side panel, dialogs and controls |
| `js/engine.js` | AI search (minimax with alpha-beta pruning) |
| `js/coach.js`, `js/review.js`, `js/stats.js` | Coach tips, game review and statistics |
| `js/storage.js`, `js/themes.js`, `js/util.js` | Saved data, themes and helpers |

## Offline and install

`sw.js` caches the app and its two CDN libraries. The app's own files are fetched fresh whenever you're online, so normal changes go live without extra steps. If you add, rename or remove a file, add it to `APP_FILES` in `sw.js` and bump the `CACHE` name.

## Deploy

GitHub Pages serves the `main` branch root as a static site; there is no build step.
