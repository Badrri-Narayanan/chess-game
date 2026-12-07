// After-game review: grade each of the player's moves against the engine's best move.
import { Chess } from './vendor.js';
import { searchRoot, scoreMove, evaluatePosition, isMateScore, formatScore } from './engine.js';
import { pieceName, nextTick } from './util.js';

export const MOVE_CLASSES = {
  best: { label: 'Best', symbol: '★', color: '#22c55e' },
  good: { label: 'Good', symbol: '✓', color: '#60a5fa' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#facc15' },
  mistake: { label: 'Mistake', symbol: '?', color: '#fb923c' },
  blunder: { label: 'Blunder', symbol: '??', color: '#ef4444' }
};

/** White's winning chances (0–100) for a score, using the same curve as Lichess. */
export function winChance(score) {
  const cp = isMateScore(score) ? Math.sign(score) * 1500 : Math.max(-1500, Math.min(1500, score));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function classify(loss, matchedBest) {
  if (matchedBest || loss < 1) return 'best';
  if (loss < 5) return 'good';
  if (loss < 10) return 'inaccuracy';
  if (loss < 15) return 'mistake';
  return 'blunder';
}

const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

function explain(chess, played, best, cls, bestScore, playedScore, depth) {
  if (cls === 'best') {
    return played.san === best.san ? 'The engine\'s top choice.' : 'As good as the engine\'s top choice.';
  }
  if (cls === 'good') return `Solid move. ${best.san} was slightly better.`;

  const parts = [];
  const missedMate = isMateScore(bestScore) && bestScore > 0 && !(isMateScore(playedScore) && playedScore > 0);
  if (missedMate) parts.push(`You missed a forced checkmate starting with ${best.san}.`);
  else if (best.captured && !played.captured) parts.push(`${best.san} would have won a ${pieceName(best.captured)}.`);
  else parts.push(`${best.san} was stronger.`);

  chess.move(played);
  const reply = chess.isGameOver() ? null : searchRoot(chess, Math.max(1, depth - 1));
  chess.undo();
  if (reply) {
    if (isMateScore(playedScore) && playedScore < 0) {
      parts.push(`It allows a forced checkmate, starting with ${reply.move.san}.`);
    } else if (reply.move.captured) {
      parts.push(`It allows ${reply.move.san}, capturing your ${pieceName(reply.move.captured)}.`);
    }
  }
  parts.push(`(${formatScore(bestScore)} → ${formatScore(playedScore)})`);
  return parts.join(' ');
}

/**
 * Analyse a finished game. Yields to the browser between moves so the page stays responsive.
 * Returns null if cancelled.
 */
export async function analyzeGame(sanMoves, { depth = 2, onProgress, isCancelled } = {}) {
  const chess = new Chess();
  const plies = [];
  const counts = Object.fromEntries(Object.keys(MOVE_CLASSES).map((key) => [key, 0]));
  let accuracySum = 0;
  let playerMoves = 0;

  for (let i = 0; i < sanMoves.length; i++) {
    if (isCancelled?.()) return null;
    const color = chess.turn();
    const played = chess.move(sanMoves[i]);
    chess.undo();
    const entry = { ply: i, san: played.san, color, from: played.from, to: played.to };

    if (color === 'w') {
      const best = searchRoot(chess, depth);
      const matchedBest = played.san === best.move.san;
      const playedScore = matchedBest ? best.score : scoreMove(chess, played, depth);
      const bestScore = Math.max(best.score, playedScore);
      const loss = Math.max(0, winChance(bestScore) - winChance(playedScore));
      const cls = classify(loss, matchedBest);

      entry.cls = cls;
      entry.evalBefore = bestScore;
      entry.evalAfter = playedScore;
      entry.best = { san: best.move.san, from: best.move.from, to: best.move.to };
      entry.note = explain(chess, played, best.move, cls, bestScore, playedScore, depth);
      counts[cls]++;
      accuracySum += moveAccuracy(loss);
      playerMoves++;
    }

    chess.move(played);
    plies.push(entry);
    onProgress?.((i + 1) / sanMoves.length);
    await nextTick();
  }

  const finalEval = chess.isGameOver() ? evaluatePosition(chess) : (searchRoot(chess, depth)?.score ?? 0);
  plies.forEach((entry, i) => {
    if (entry.color === 'b') entry.evalAfter = plies[i + 1]?.evalBefore ?? finalEval;
  });

  return {
    depth,
    accuracy: playerMoves ? Math.round((accuracySum / playerMoves) * 10) / 10 : null,
    counts,
    plies
  };
}
