// Learning tips: simple, explainable checks that run after every move.
import { pieceName } from './util.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

const GENERAL_TIPS = [
  'In the opening, aim to control the centre squares (d4, e4, d5, e5) with pawns and pieces.',
  'Develop your knights and bishops before moving the same piece twice.',
  'Castle early to tuck your king away and connect your rooks.',
  'Before every move, ask: what is my opponent threatening?',
  'Look for checks, captures and threats — for you and for your opponent.',
  'A piece is "hanging" when it can be captured for free. Count attackers and defenders.',
  'Rooks love open files — put them where there are no pawns in front of them.',
  'Knights are strongest in the centre. A knight on the rim is dim.',
  'Trade pieces when you are ahead in material; avoid trades when you are behind.',
  'In the endgame, bring your king into the action — it becomes a strong piece.',
  'Two bishops working together are often worth more than a bishop and a knight.',
  'Passed pawns must be pushed — especially in the endgame.'
];

/** Pieces of `color` (not the king) that can be won: undefended, or attacked by something cheaper. */
export function findHanging(chess, color) {
  const enemy = color === 'w' ? 'b' : 'w';
  const hanging = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k') continue;
      const attackers = chess.attackers(cell.square, enemy);
      if (attackers.length === 0) continue;
      const defended = chess.attackers(cell.square, color).length > 0;
      const cheapestAttacker = Math.min(...attackers.map((square) => VALUE[chess.get(square).type]));
      if (!defended || cheapestAttacker < VALUE[cell.type]) {
        hanging.push({ square: cell.square, type: cell.type, defended });
      }
    }
  }
  return hanging.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
}

function undevelopedMinorPieces(chess) {
  const home = { b1: 'n', g1: 'n', c1: 'b', f1: 'b' };
  return Object.entries(home).filter(([square, type]) => {
    const piece = chess.get(square);
    return piece && piece.color === 'w' && piece.type === type;
  }).length;
}

const isCastle = (move) => move.flags.includes('k') || move.flags.includes('q');

const PRIORITY = { danger: 0, warn: 1, good: 2, info: 3 };
const pickTip = (tips) => tips.filter(Boolean).sort((a, b) => PRIORITY[a.type] - PRIORITY[b.type])[0] ?? null;

export class Coach {
  constructor() {
    this.reset();
  }

  reset() {
    this.shown = new Set();
    this.tipIndex = Math.floor(Math.random() * GENERAL_TIPS.length);
  }

  nextGeneralTip() {
    const tip = GENERAL_TIPS[this.tipIndex % GENERAL_TIPS.length];
    this.tipIndex++;
    return tip;
  }

  once(id, tip) {
    if (this.shown.has(id)) return null;
    this.shown.add(id);
    return tip;
  }

  welcome() {
    return { type: 'info', title: 'New game — you play White', text: this.nextGeneralTip() };
  }

  takeback() {
    return {
      type: 'info',
      title: 'Move taken back',
      text: 'Before you move again, check what each of the AI\'s pieces is attacking.'
    };
  }

  /** `chess` is the position after the player's move (Black to move). */
  afterPlayerMove(chess, move, previousPlayerMove) {
    const moveNumber = chess.moveNumber();
    const movedType = move.promotion ?? move.piece;
    const hanging = findHanging(chess, 'w');
    const movedPieceHanging = hanging.find((h) => h.square === move.to);
    const tips = [];

    if (movedPieceHanging) {
      tips.push({
        type: 'warn',
        title: 'Your move: careful',
        text: `Your ${pieceName(movedType)} on ${move.to} can be ${movedPieceHanging.defended ? 'won by a cheaper piece' : 'captured for free'}. Check what your opponent attacks before you move.`
      });
    } else if (hanging.length) {
      const piece = hanging[0];
      tips.push({
        type: 'warn',
        title: 'Your move: watch out',
        text: `Your ${pieceName(piece.type)} on ${piece.square} is ${piece.defended ? 'attacked by a cheaper piece' : 'undefended and under attack'}.`
      });
    }

    if (move.captured && !movedPieceHanging) {
      tips.push({ type: 'good', title: 'Your move: nice capture', text: `You won a ${pieceName(move.captured)}.` });
    }
    if (isCastle(move)) {
      tips.push(this.once('castled', {
        type: 'good',
        title: 'Your move: castled',
        text: 'Your king is safer and your rooks can now work together.'
      }));
    }

    if (moveNumber <= 10) {
      if (move.piece === 'p' && ['e4', 'd4'].includes(move.to) && moveNumber <= 3) {
        tips.push(this.once('centre', {
          type: 'good',
          title: 'Your move: good start',
          text: 'A central pawn controls key squares and opens lines for your bishop and queen.'
        }));
      }
      if (move.piece === 'q' && moveNumber <= 5) {
        tips.push(this.once('early-queen', {
          type: 'info',
          title: 'Your move: early queen',
          text: 'Bringing the queen out early lets the opponent gain time by attacking it. Develop knights and bishops first.'
        }));
      }
      if (move.piece === 'n' && ['a', 'h'].includes(move.to[0])) {
        tips.push(this.once('rim', {
          type: 'info',
          title: 'Your move: knight on the rim',
          text: 'A knight on the edge controls fewer squares. Knights usually belong near the centre.'
        }));
      }
      if (move.piece === 'p' && move.from === 'f2') {
        tips.push(this.once('f-pawn', {
          type: 'info',
          title: 'Your move: f-pawn',
          text: 'Moving the f-pawn early weakens the diagonal to your king. Be careful of checks on e1–h4.'
        }));
      }
      if (previousPlayerMove && previousPlayerMove.to === move.from && move.piece !== 'p' && undevelopedMinorPieces(chess) >= 2) {
        tips.push(this.once('tempo', {
          type: 'info',
          title: 'Your move: develop',
          text: 'You moved the same piece twice while others are still at home. Try to bring a new piece into play each move.'
        }));
      }
    }

    const king = chess.get('e1');
    const rights = chess.getCastlingRights('w');
    if (moveNumber >= 10 && king?.type === 'k' && king.color === 'w' && (rights.k || rights.q)) {
      tips.push(this.once('castle-late', {
        type: 'info',
        title: 'King safety',
        text: 'Your king is still in the centre. Consider castling soon.'
      }));
    }

    const tip = pickTip(tips);
    if (tip) return tip;
    if (moveNumber % 3 === 0) return { type: 'info', title: 'Tip', text: this.nextGeneralTip() };
    return { type: 'good', title: 'Your move', text: 'No pieces left hanging. Nicely done.' };
  }

  /** `chess` is the position after the AI's move (White to move). */
  afterAiMove(chess, move) {
    if (chess.isGameOver()) return null;
    const tips = [];

    if (chess.inCheck()) {
      tips.push({
        type: 'danger',
        title: 'Check!',
        text: `The ${pieceName(move.piece)} on ${move.to} is checking your king. Move the king, block the check, or capture the attacker.`
      });
    }

    const forked = [];
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== 'w' || VALUE[cell.type] < 3) continue;
        if (chess.attackers(cell.square, 'b').includes(move.to)) forked.push(cell);
      }
    }
    if (forked.length >= 2) {
      const names = forked.map((cell) => `${pieceName(cell.type)} (${cell.square})`).join(' and ');
      tips.push({
        type: 'warn',
        title: 'Fork!',
        text: `The AI's ${pieceName(move.piece)} on ${move.to} attacks your ${names}. Save the most valuable piece — or counter-attack.`
      });
    }

    if (move.captured) {
      const canRecapture = chess.attackers(move.to, 'w').length > 0;
      tips.push({
        type: canRecapture ? 'info' : 'warn',
        title: 'Capture',
        text: `The AI took your ${pieceName(move.captured)} on ${move.to}.${canRecapture ? ' You can recapture.' : ''}`
      });
    }

    const hanging = findHanging(chess, 'w');
    if (hanging.length) {
      const piece = hanging[0];
      tips.push({
        type: 'warn',
        title: 'Under attack',
        text: `Your ${pieceName(piece.type)} on ${piece.square} is ${piece.defended ? 'attacked by a cheaper piece' : 'attacked and undefended'}.`
      });
    }

    const targets = findHanging(chess, 'b');
    if (targets.length) {
      const target = targets[0];
      tips.push({
        type: 'good',
        title: 'Opportunity',
        text: `The AI's ${pieceName(target.type)} on ${target.square} looks vulnerable. Can you win it safely?`
      });
    }

    return pickTip(tips);
  }

  hint(move) {
    let reason = '';
    if (move.san.includes('#')) reason = ' — it is checkmate!';
    else if (move.captured) reason = ` — it wins a ${pieceName(move.captured)}.`;
    else if (isCastle(move)) reason = ' — get your king to safety.';
    else if (move.san.includes('+')) reason = ' — it gives check.';
    else if (move.promotion) reason = ' — promote your pawn.';
    return { type: 'hint', title: 'Hint', text: `Try ${move.san}${reason || '.'} The green arrow shows the move.` };
  }
}
