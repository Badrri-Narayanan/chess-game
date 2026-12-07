// Minimax search with alpha-beta pruning on top of chess.js.
// Scores are in centipawns from White's point of view: positive favours White.

export const MATE_SCORE = 1_000_000;
const MATE_THRESHOLD = MATE_SCORE - 1000;

export const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const ATTACKER_COST = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 1000 };

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1).
const POSITION_BONUS = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 25, 25, 10, 5, 5],
    [0, 0, 0, 20, 20, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0]
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 10, 15, 15, 10, 0, -30],
    [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30],
    [-30, 5, 10, 15, 15, 10, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50]
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10],
    [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20]
  ],
  r: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 5, 5, 0, 0, 0]
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20]
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20]
  ]
};

export function evaluateMaterial(chess) {
  let score = 0;
  const board = chess.board();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (!piece) continue;
      const bonus = POSITION_BONUS[piece.type][piece.color === 'w' ? row : 7 - row][col];
      const total = PIECE_VALUES[piece.type] + bonus;
      score += piece.color === 'w' ? total : -total;
    }
  }
  return score;
}

export function evaluatePosition(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  if (chess.isDraw()) return 0;
  return evaluateMaterial(chess);
}

const isDrawn = (chess) =>
  chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition();

const mateScoreFor = (chess, ply) => (chess.turn() === 'w' ? -(MATE_SCORE - ply) : MATE_SCORE - ply);

function moveOrderScore(move) {
  let score = 0;
  if (move.captured) score += 10 * PIECE_VALUES[move.captured] - ATTACKER_COST[move.piece] + 1;
  if (move.promotion) score += PIECE_VALUES[move.promotion];
  return score;
}

// Most valuable victim / least valuable attacker first, so alpha-beta cuts sooner.
export function orderMoves(moves) {
  return moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
}

function minimax(chess, depth, alpha, beta, ply) {
  if (isDrawn(chess)) return 0;

  if (depth === 0) {
    // Only pay for move generation at the leaves when a checkmate is possible.
    if (chess.inCheck() && chess.moves().length === 0) return mateScoreFor(chess, ply);
    return evaluateMaterial(chess);
  }

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return chess.inCheck() ? mateScoreFor(chess, ply) : 0;
  orderMoves(moves);

  if (chess.turn() === 'w') {
    let best = -Infinity;
    for (const move of moves) {
      chess.move(move);
      const score = minimax(chess, depth - 1, alpha, beta, ply + 1);
      chess.undo();
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    chess.move(move);
    const score = minimax(chess, depth - 1, alpha, beta, ply + 1);
    chess.undo();
    if (score < best) best = score;
    if (score < beta) beta = score;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Best move for the side to move. `jitter` adds a little randomness between near-equal moves.
 * Returns { move, score } or null when there are no legal moves.
 */
export function searchRoot(chess, depth, { jitter = 0 } = {}) {
  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) return null;

  const white = chess.turn() === 'w';
  let bestMove = moves[0];
  let bestScore = white ? -Infinity : Infinity;
  let bestKey = bestScore;

  for (const move of moves) {
    chess.move(move);
    const alpha = white ? bestKey - jitter : -Infinity;
    const beta = white ? Infinity : bestKey + jitter;
    const score = minimax(chess, depth - 1, alpha, beta, 1);
    chess.undo();

    const key = jitter ? score + (Math.random() - 0.5) * jitter : score;
    if (white ? key > bestKey : key < bestKey) {
      bestKey = key;
      bestScore = score;
      bestMove = move;
    }
  }
  return { move: bestMove, score: bestScore };
}

/** Exact score of one move searched to `depth` plies (including the move itself). */
export function scoreMove(chess, move, depth) {
  chess.move(move);
  const score = minimax(chess, depth - 1, -Infinity, Infinity, 1);
  chess.undo();
  return score;
}

export function chooseAiMove(chess, depth) {
  return searchRoot(chess, depth, { jitter: 8 })?.move ?? null;
}

export const isMateScore = (score) => Math.abs(score) >= MATE_THRESHOLD;

export function formatScore(score) {
  if (score == null) return '–';
  if (isMateScore(score)) {
    const moves = Math.ceil((MATE_SCORE - Math.abs(score)) / 2);
    return `${score > 0 ? '+' : '-'}M${moves}`;
  }
  const pawns = score / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}
