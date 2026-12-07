import { Phaser } from './vendor.js';
import { ChessScene, BOARD_SIZE } from './scene.js';
import { GameController } from './game.js';
import { UI } from './ui.js';
import { loadSettings } from './storage.js';
import { setupPwa } from './pwa.js';

const ui = new UI();
const scene = new ChessScene();
const controller = new GameController({ scene, ui, settings: loadSettings() });

ui.bind(controller);
setupPwa({ installButton: document.getElementById('btn-install'), toast: (message) => ui.toast(message) });
scene.onSquareClick = (square) => controller.handleSquareClick(square);
scene.onReady = () => controller.start();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  width: BOARD_SIZE,
  height: BOARD_SIZE,
  backgroundColor: '#1a1d24',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene
});
