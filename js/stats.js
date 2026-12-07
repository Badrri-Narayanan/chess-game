import { fullMoves } from './util.js';

const RESULT_KEY = { win: 'w', draw: 'd', loss: 'l' };

export function computeStats(games) {
  const stats = {
    total: games.length,
    wins: 0,
    draws: 0,
    losses: 0,
    winRate: 0,
    byDifficulty: { 1: { w: 0, d: 0, l: 0 }, 2: { w: 0, d: 0, l: 0 }, 3: { w: 0, d: 0, l: 0 } },
    currentStreak: 0,
    bestStreak: 0,
    fastestWin: null,
    checkmates: 0,
    movesPlayed: 0,
    hintsUsed: 0,
    takebacks: 0,
    reviewed: 0,
    avgAccuracy: null
  };

  let streak = 0;
  let accuracySum = 0;
  const chronological = [...games].sort((a, b) => a.endedAt - b.endedAt);

  for (const game of chronological) {
    const key = RESULT_KEY[game.result];
    if (key === 'w') stats.wins++;
    else if (key === 'd') stats.draws++;
    else stats.losses++;
    (stats.byDifficulty[game.difficulty] ??= { w: 0, d: 0, l: 0 })[key]++;

    const moves = fullMoves(game.moves.length);
    if (game.result === 'win') {
      streak++;
      stats.bestStreak = Math.max(stats.bestStreak, streak);
      if (stats.fastestWin === null || moves < stats.fastestWin) stats.fastestWin = moves;
      if (game.reason === 'checkmate') stats.checkmates++;
    } else {
      streak = 0;
    }

    stats.movesPlayed += moves;
    stats.hintsUsed += game.hintsUsed ?? 0;
    stats.takebacks += game.takebacks ?? 0;
    if (game.review?.accuracy != null) {
      stats.reviewed++;
      accuracySum += game.review.accuracy;
    }
  }

  stats.currentStreak = streak;
  stats.winRate = stats.total ? Math.round((stats.wins / stats.total) * 100) : 0;
  stats.avgAccuracy = stats.reviewed ? Math.round((accuracySum / stats.reviewed) * 10) / 10 : null;
  return stats;
}
