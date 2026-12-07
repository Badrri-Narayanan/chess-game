// Phaser scene: draws whatever board state it is given and reports square clicks.
import { Phaser } from './vendor.js';
import { getBoardColors, getPieceStyle, glyphFor, hexToNumber } from './themes.js';

export const BOARD_SIZE = 560;
export const TILE = BOARD_SIZE / 8;

const FILES = 'abcdefgh';
const ANIMATION_MS = { off: 0, fast: 90, normal: 170, slow: 320 };
const LAST_MOVE_COLOR = 0xf7ec5a;
const SELECTED_COLOR = 0xf6f669;
const DOT_COLOR = 0x1e293b;
const CHECK_COLOR = 0xef4444;
const CONFETTI_COLORS = [0xfacc15, 0x22c55e, 0x3b82f6, 0xef4444, 0xa855f7, 0xf97316];

const DEPTH = { board: 0, marks: 1, coords: 2, selection: 3, pieces: 5, arrows: 8, moving: 10, confetti: 20 };

export const coordsToSquare = (col, row) => `${FILES[col]}${8 - row}`;
export const squareToCoords = (square) => ({ col: square.charCodeAt(0) - 97, row: 8 - Number(square[1]) });

function squareCenter(square) {
  const { col, row } = squareToCoords(square);
  return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
}

const randomBetween = (min, max) => min + Math.random() * (max - min);

export class ChessScene extends Phaser.Scene {
  constructor() {
    super('ChessScene');
    this.onReady = null;
    this.onSquareClick = null;
    this.prefs = null;
    this.currentState = null;
    this.pieceSprites = new Map();
    this.coordTexts = [];
    this.animating = false;
  }

  create() {
    this.boardGfx = this.add.graphics().setDepth(DEPTH.board);
    this.markGfx = this.add.graphics().setDepth(DEPTH.marks);
    this.selectionGfx = this.add.graphics().setDepth(DEPTH.selection);
    this.arrowGfx = this.add.graphics().setDepth(DEPTH.arrows);

    this.input.on('pointerdown', (pointer) => {
      const col = Math.floor(pointer.x / TILE);
      const row = Math.floor(pointer.y / TILE);
      if (col < 0 || col > 7 || row < 0 || row > 7) return;
      this.onSquareClick?.(coordsToSquare(col, row));
    });

    this.onReady?.();
  }

  applyPrefs(prefs) {
    this.prefs = prefs;
    if (!this.boardGfx) return;
    this.drawBoard();
    this.drawCoordinates();
    if (this.currentState && !this.animating) this.drawState(this.currentState);
  }

  /**
   * state: { board, lastMove, lastMoveColor, checkSquare, selected, legalTargets, arrows }
   */
  drawState(state) {
    this.currentState = state;
    if (!this.boardGfx || !this.prefs) return;
    this.drawMarks(state);
    this.drawSelection(state);
    this.drawArrows(state.arrows ?? []);
    this.drawPieces(state.board);
  }

  drawBoard() {
    const { light, dark } = getBoardColors(this.prefs);
    this.boardGfx.clear();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        this.boardGfx.fillStyle(hexToNumber((row + col) % 2 === 0 ? light : dark), 1);
        this.boardGfx.fillRect(col * TILE, row * TILE, TILE, TILE);
      }
    }
  }

  drawCoordinates() {
    this.coordTexts.forEach((text) => text.destroy());
    this.coordTexts = [];
    if (!this.prefs.showCoordinates) return;

    const { light, dark } = getBoardColors(this.prefs);
    const style = (onLightSquare) => ({
      fontFamily: 'system-ui, sans-serif',
      fontSize: '13px',
      fontStyle: 'bold',
      color: onLightSquare ? dark : light
    });

    for (let col = 0; col < 8; col++) {
      const onLight = (col + 7) % 2 === 0;
      const text = this.add.text(col * TILE + TILE - 4, BOARD_SIZE - 2, FILES[col], style(onLight));
      this.coordTexts.push(text.setOrigin(1, 1).setDepth(DEPTH.coords));
    }
    for (let row = 0; row < 8; row++) {
      const onLight = row % 2 === 0;
      const text = this.add.text(4, row * TILE + 3, String(8 - row), style(onLight));
      this.coordTexts.push(text.setOrigin(0, 0).setDepth(DEPTH.coords));
    }
  }

  fillSquare(gfx, square, color, alpha) {
    const { col, row } = squareToCoords(square);
    gfx.fillStyle(color, alpha);
    gfx.fillRect(col * TILE, row * TILE, TILE, TILE);
  }

  drawMarks({ lastMove, lastMoveColor, checkSquare }) {
    this.markGfx.clear();
    if (lastMove && (this.prefs.highlightLastMove || lastMoveColor)) {
      const color = lastMoveColor ? hexToNumber(lastMoveColor) : LAST_MOVE_COLOR;
      const alpha = lastMoveColor ? 0.5 : 0.42;
      this.fillSquare(this.markGfx, lastMove.from, color, alpha);
      this.fillSquare(this.markGfx, lastMove.to, color, alpha);
    }
    if (checkSquare) {
      const { x, y } = squareCenter(checkSquare);
      this.markGfx.fillStyle(CHECK_COLOR, 0.25);
      this.markGfx.fillCircle(x, y, TILE * 0.5);
      this.markGfx.fillStyle(CHECK_COLOR, 0.45);
      this.markGfx.fillCircle(x, y, TILE * 0.34);
    }
  }

  drawSelection({ selected, legalTargets = [] }) {
    this.selectionGfx.clear();
    if (!selected) return;
    this.fillSquare(this.selectionGfx, selected, SELECTED_COLOR, 0.55);
    if (!this.prefs.showLegalMoves) return;

    for (const target of legalTargets) {
      const { x, y } = squareCenter(target.to);
      if (target.capture) {
        this.selectionGfx.lineStyle(4, DOT_COLOR, 0.45);
        this.selectionGfx.strokeCircle(x, y, TILE * 0.42);
      } else {
        this.selectionGfx.fillStyle(DOT_COLOR, 0.35);
        this.selectionGfx.fillCircle(x, y, TILE * 0.16);
      }
    }
  }

  drawArrows(arrows) {
    this.arrowGfx.clear();
    for (const arrow of arrows) {
      const color = hexToNumber(arrow.color);
      const from = squareCenter(arrow.from);
      const to = squareCenter(arrow.to);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const ux = dx / length;
      const uy = dy / length;
      const headLength = TILE * 0.38;
      const headWidth = TILE * 0.26;
      const baseX = to.x - ux * headLength;
      const baseY = to.y - uy * headLength;

      this.arrowGfx.lineStyle(TILE * 0.15, color, 0.82);
      this.arrowGfx.lineBetween(from.x + ux * TILE * 0.2, from.y + uy * TILE * 0.2, baseX, baseY);
      this.arrowGfx.fillStyle(color, 0.82);
      this.arrowGfx.fillTriangle(
        to.x, to.y,
        baseX - uy * headWidth, baseY + ux * headWidth,
        baseX + uy * headWidth, baseY - ux * headWidth
      );
    }
  }

  drawPieces(board) {
    this.pieceSprites.forEach((sprite) => sprite.destroy());
    this.pieceSprites.clear();

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const cell = board[row][col];
        if (!cell) continue;
        const square = coordsToSquare(col, row);
        this.pieceSprites.set(square, this.createPiece(cell, col * TILE + TILE / 2, row * TILE + TILE / 2));
      }
    }
  }

  createPiece(cell, x, y) {
    const style = getPieceStyle(this.prefs, cell.color);
    const text = this.add
      .text(x, y, glyphFor(this.prefs, cell.color, cell.type), {
        fontSize: `${Math.floor(TILE * 0.72)}px`,
        color: style.fill,
        stroke: style.stroke,
        strokeThickness: style.strokeThickness
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.pieces);

    if (style.glow) text.setShadow(0, 0, style.glow, 12, true, true);
    else text.setShadow(0, 2, 'rgba(0, 0, 0, 0.35)', 3, false, true);
    return text;
  }

  /** Slide the moving piece, then draw `nextState`. */
  animateMove(move, nextState, onComplete) {
    const duration = ANIMATION_MS[this.prefs.animationSpeed] ?? ANIMATION_MS.normal;
    const sprite = this.pieceSprites.get(move.from);
    this.selectionGfx.clear();
    this.arrowGfx.clear();

    if (!sprite || duration === 0) {
      this.drawState(nextState);
      onComplete?.();
      return;
    }

    this.animating = true;
    const victim = this.pieceSprites.get(move.to);
    if (victim) this.tweens.add({ targets: victim, alpha: 0, duration });

    const destination = squareCenter(move.to);
    sprite.setDepth(DEPTH.moving);
    this.tweens.add({
      targets: sprite,
      x: destination.x,
      y: destination.y,
      duration,
      ease: 'Power2',
      onComplete: () => {
        this.animating = false;
        this.drawState(nextState);
        onComplete?.();
      }
    });
  }

  /** Stop piece animations (confetti keeps falling). */
  cancelAnimations() {
    const sprites = [...this.pieceSprites.values()];
    if (sprites.length) this.tweens.killTweensOf(sprites);
    this.animating = false;
  }

  confetti() {
    for (let i = 0; i < 90; i++) {
      const x = randomBetween(0, BOARD_SIZE);
      const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
      const piece = this.add
        .rectangle(x, randomBetween(-160, -10), randomBetween(6, 11), randomBetween(10, 16), color)
        .setDepth(DEPTH.confetti)
        .setAngle(randomBetween(0, 360));

      this.tweens.add({
        targets: piece,
        y: BOARD_SIZE + 30,
        x: x + randomBetween(-80, 80),
        angle: piece.angle + randomBetween(180, 720),
        duration: randomBetween(1600, 2800),
        delay: randomBetween(0, 500),
        ease: 'Sine.easeIn',
        onComplete: () => piece.destroy()
      });
    }
  }
}
