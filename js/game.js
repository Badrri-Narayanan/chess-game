// Game controller: owns the live game, the AI turn, persistence and review mode.
import { Chess } from './vendor.js';
import { chooseAiMove, searchRoot } from './engine.js';
import { Coach } from './coach.js';
import { analyzeGame, MOVE_CLASSES } from './review.js';
import { computeStats } from './stats.js';
import * as store from './storage.js';
import { uid, DIFFICULTY_NAMES, fullMoves } from './util.js';

const AI_DELAY_MS = 250;
const HINT_ARROW_COLOR = '#22c55e';

const DRAW_REASONS = {
  stalemate: 'Stalemate — the side to move has no legal moves but is not in check.',
  insufficient: 'Insufficient material — neither side can deliver checkmate.',
  threefold: 'Threefold repetition — the same position appeared three times.',
  fifty: '50-move rule — fifty moves passed without a capture or pawn move.'
};

const RESULT_HEADERS = { win: '1-0', loss: '0-1', draw: '1/2-1/2' };

function buildPositions(sanMoves) {
  const chess = new Chess();
  const positions = [{ board: chess.board(), lastMove: null, checkSquare: null }];
  for (const san of sanMoves) {
    const move = chess.move(san);
    positions.push({
      board: chess.board(),
      lastMove: { from: move.from, to: move.to },
      checkSquare: chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null
    });
  }
  return positions;
}

export class GameController {
  constructor({ scene, ui, settings }) {
    this.scene = scene;
    this.ui = ui;
    this.settings = settings;
    this.coach = new Coach();
    this.chess = new Chess();
    this.mode = 'play';
    this.selected = null;
    this.legalMoves = [];
    this.hintArrow = null;
    this.aiTimer = null;
    this.aiThinking = false;
    this.animating = false;
    this.animationToken = 0;
    this.record = null;
    this.finished = null;
    this.lastPlayerMove = null;
    this.playerTip = null;
    this.coachTips = [];
    this.review = null;
    this.games = store.loadGames();
  }

  // ---------- lifecycle ----------

  start() {
    this.scene.applyPrefs(this.settings);
    this.ui.renderSettings(this.settings);
    this.ui.setDifficulty(this.settings.difficulty);

    if (!this.restoreGame()) this.resetGame();
    this.refreshHistory();
    this.renderLive();
    this.maybeTriggerAi();
  }

  restoreGame() {
    const saved = store.loadCurrentGame();
    if (!saved || !Array.isArray(saved.moves) || saved.moves.length === 0) return false;
    try {
      const chess = new Chess();
      saved.moves.forEach((san) => chess.move(san));
      if (chess.isGameOver()) throw new Error('Saved game already finished');
      this.chess = chess;
      this.record = { ...saved, moves: chess.history() };
      this.lastPlayerMove = this.findLastPlayerMove();
      this.coach.reset();
      this.setCoach([{ type: 'info', title: 'Welcome back', text: 'Your unfinished game was restored.' }]);
      return true;
    } catch {
      store.clearCurrentGame();
      return false;
    }
  }

  resetGame() {
    this.cancelAi();
    this.scene.cancelAnimations();
    this.animating = false;
    this.animationToken++;
    this.chess = new Chess();
    this.selected = null;
    this.legalMoves = [];
    this.hintArrow = null;
    this.finished = null;
    this.lastPlayerMove = null;
    this.playerTip = null;
    this.record = {
      id: uid(),
      startedAt: Date.now(),
      difficulty: this.settings.difficulty,
      moves: [],
      takebacks: 0,
      hintsUsed: 0
    };
    store.clearCurrentGame();
    this.coach.reset();
    this.setCoach([this.coach.welcome()]);
  }

  newGame() {
    if (this.mode === 'review') this.leaveReview();
    this.ui.hideBanner();
    this.resetGame();
    this.renderLive();
    this.ui.switchTab('game');
  }

  async requestNewGame() {
    if (this.isInProgress()) {
      const ok = await this.ui.confirm(
        'Abandon the current game and start a new one? It will not be counted in your stats.',
        { okLabel: 'New game' }
      );
      if (!ok) return;
    }
    this.newGame();
  }

  isInProgress() {
    return !this.finished && this.chess.history().length > 0;
  }

  // ---------- playing ----------

  handleSquareClick(square) {
    if (this.mode !== 'play' || this.finished || this.aiThinking || this.animating) return;
    if (this.chess.turn() !== 'w') return;

    const target = this.legalMoves.find((move) => move.to === square);
    if (this.selected && target) {
      this.playerMove(target);
      return;
    }

    const piece = this.chess.get(square);
    if (piece && piece.color === 'w' && square !== this.selected) {
      this.selected = square;
      this.legalMoves = this.chess.moves({ square, verbose: true });
    } else {
      this.selected = null;
      this.legalMoves = [];
    }
    this.renderLive();
  }

  playerMove(target) {
    const previousPlayerMove = this.lastPlayerMove;
    const move = this.chess.move({
      from: target.from,
      to: target.to,
      promotion: target.promotion ? 'q' : undefined
    });
    this.lastPlayerMove = move;
    this.selected = null;
    this.legalMoves = [];
    this.hintArrow = null;
    this.saveProgress();

    const tip = this.settings.coachEnabled ? this.coach.afterPlayerMove(this.chess, move, previousPlayerMove) : null;
    this.animate(move, () => {
      if (this.checkGameOver()) return;
      this.playerTip = tip;
      this.setCoach([tip]);
      this.maybeTriggerAi();
    });
  }

  maybeTriggerAi() {
    if (this.finished || this.aiThinking || this.chess.turn() !== 'b') return;
    this.aiThinking = true;
    this.renderLive();

    // The short delay lets the "thinking" status paint before the synchronous search starts.
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const move = chooseAiMove(this.chess, this.settings.difficulty);
      this.aiThinking = false;
      if (!move) {
        this.checkGameOver();
        this.renderLive();
        return;
      }

      const played = this.chess.move(move);
      this.saveProgress();
      const tip = this.settings.coachEnabled ? this.coach.afterAiMove(this.chess, played) : null;
      this.animate(played, () => {
        if (this.checkGameOver()) return;
        this.setCoach([this.playerTip, tip]);
      });
    }, AI_DELAY_MS);
  }

  cancelAi() {
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.aiTimer = null;
    this.aiThinking = false;
  }

  animate(move, onDone) {
    if (this.mode !== 'play') {
      // Reviewing another game: apply silently, the board shows the review.
      onDone?.();
      this.renderLive();
      return;
    }
    this.animating = true;
    const token = ++this.animationToken;
    this.renderControls();
    this.renderMoveList();
    this.scene.animateMove(move, this.liveState(), () => {
      if (token !== this.animationToken) return;
      this.animating = false;
      onDone?.();
      this.renderLive();
    });
  }

  undo() {
    if (this.mode !== 'play' || this.finished || this.animating) return;
    if (this.chess.history().length === 0) return;
    this.cancelAi();

    // Take back the AI's reply too, so it is the player's turn again.
    this.chess.undo();
    if (this.chess.turn() === 'b') this.chess.undo();

    this.record.takebacks++;
    this.selected = null;
    this.legalMoves = [];
    this.hintArrow = null;
    this.playerTip = null;
    this.lastPlayerMove = this.findLastPlayerMove();
    this.saveProgress();
    this.setCoach([this.coach.takeback()]);
    this.renderLive();
  }

  hint() {
    if (this.mode !== 'play' || this.finished || this.aiThinking || this.animating) return;
    if (this.chess.turn() !== 'w') return;

    this.ui.renderStatus('Looking for a good move…', 'thinking');
    setTimeout(() => {
      const result = searchRoot(this.chess, Math.max(2, this.settings.difficulty));
      if (!result) return;
      this.record.hintsUsed++;
      this.saveProgress();
      this.hintArrow = { from: result.move.from, to: result.move.to, color: HINT_ARROW_COLOR };
      this.setCoach([this.coach.hint(result.move)]);
      this.renderLive();
    }, 30);
  }

  async requestResign() {
    if (!this.isInProgress() || this.mode !== 'play') return;
    const ok = await this.ui.confirm('Resign this game? It will count as a loss.', { okLabel: 'Resign', danger: true });
    if (ok && this.isInProgress()) this.finishGame('loss', 'resign');
  }

  setDifficulty(difficulty) {
    this.updateSettings({ difficulty });
    if (this.record && !this.finished) {
      this.record.difficulty = difficulty;
      this.saveProgress();
    }
  }

  findLastPlayerMove() {
    const history = this.chess.history({ verbose: true });
    for (let i = history.length - 1; i >= 0; i--) if (history[i].color === 'w') return history[i];
    return null;
  }

  saveProgress() {
    if (this.finished) return;
    this.record.moves = this.chess.history();
    if (this.record.moves.length) store.saveCurrentGame(this.record);
    else store.clearCurrentGame();
  }

  // ---------- game over ----------

  checkGameOver() {
    const chess = this.chess;
    if (!chess.isGameOver()) return false;
    if (chess.isCheckmate()) {
      this.finishGame(chess.turn() === 'w' ? 'loss' : 'win', 'checkmate');
    } else {
      const reason = chess.isStalemate() ? 'stalemate'
        : chess.isInsufficientMaterial() ? 'insufficient'
          : chess.isThreefoldRepetition() ? 'threefold'
            : 'fifty';
      this.finishGame('draw', reason);
    }
    return true;
  }

  finishGame(result, reason) {
    this.cancelAi();
    this.selected = null;
    this.legalMoves = [];
    this.hintArrow = null;

    const record = {
      ...this.record,
      moves: this.chess.history(),
      difficulty: this.settings.difficulty,
      result,
      reason,
      endedAt: Date.now(),
      review: null
    };
    this.finished = record;
    store.saveGame(record);
    store.clearCurrentGame();
    this.refreshHistory();
    this.renderLive();

    const stats = computeStats(this.games);
    this.ui.showBanner(this.bannerFor(record, stats));
    if (result === 'win') this.scene.confetti();
    this.setCoach([{
      type: result === 'win' ? 'good' : 'info',
      title: 'Game over',
      text: 'Open the review to see your accuracy and the moves where the game turned.'
    }]);
  }

  bannerFor(record, stats) {
    const level = DIFFICULTY_NAMES[record.difficulty];
    const moves = fullMoves(record.moves.length);
    const canReview = record.moves.length > 0;
    if (record.result === 'win') {
      const streak = stats.currentStreak >= 2 ? ` Win streak: ${stats.currentStreak} 🔥` : '';
      return {
        outcome: 'win', icon: '🏆', title: 'Checkmate! You win',
        subtitle: `You beat the ${level} AI in ${moves} moves.${streak}`, canReview
      };
    }
    if (record.result === 'loss') {
      return record.reason === 'resign'
        ? { outcome: 'loss', icon: '⚑', title: 'You resigned', subtitle: `The ${level} AI takes this one after ${moves} moves.`, canReview }
        : { outcome: 'loss', icon: '♚', title: 'Checkmate — the AI wins', subtitle: `The ${level} AI got you in ${moves} moves. Review the game to see where it turned.`, canReview };
    }
    return { outcome: 'draw', icon: '½', title: 'Draw', subtitle: DRAW_REASONS[record.reason], canReview };
  }

  // ---------- review ----------

  onReviewTabOpened() {
    if (this.mode !== 'review') this.ui.renderReviewEmpty(Boolean(this.finished?.moves.length));
  }

  reviewLastGame() {
    if (this.finished) this.reviewGame(this.finished.id);
  }

  async reviewGame(id) {
    const record = this.games.find((game) => game.id === id);
    if (!record || record.moves.length === 0) return;

    this.ui.hideBanner();
    if (this.review) this.review.cancelled = true;
    this.mode = 'review';
    this.selected = null;
    this.legalMoves = [];

    const review = {
      record,
      analysis: record.review,
      index: -1,
      cancelled: false,
      positions: buildPositions(record.moves)
    };
    this.review = review;
    this.ui.switchTab('review');
    this.renderControls();
    this.renderReview();

    if (review.analysis) return;
    this.ui.showReviewProgress(0);
    const analysis = await analyzeGame(record.moves, {
      depth: this.settings.reviewDepth,
      onProgress: (fraction) => {
        if (this.review === review) this.ui.showReviewProgress(fraction);
      },
      isCancelled: () => review.cancelled
    });
    if (!analysis || review.cancelled) return;

    review.analysis = analysis;
    record.review = analysis;
    store.saveGame(record);
    if (this.finished?.id === record.id) this.finished.review = analysis;
    this.refreshHistory();
    this.renderReview();
  }

  reviewStep(direction) {
    if (!this.review) return;
    const last = this.review.positions.length - 2;
    const index = this.review.index;
    const next = {
      first: -1,
      prev: Math.max(-1, index - 1),
      next: Math.min(last, index + 1),
      last
    }[direction];
    this.reviewGoTo(next);
  }

  reviewGoTo(index) {
    if (!this.review) return;
    const last = this.review.positions.length - 2;
    this.review.index = Math.max(-1, Math.min(last, index));
    this.renderReview();
  }

  renderReview() {
    const review = this.review;
    if (!review) return;
    const position = review.positions[review.index + 1];
    const ply = review.index >= 0 ? review.analysis?.plies[review.index] : null;
    const graded = ply?.color === 'w' && ply.cls;

    this.scene.drawState({
      board: position.board,
      lastMove: position.lastMove,
      lastMoveColor: graded ? MOVE_CLASSES[ply.cls].color : null,
      checkSquare: position.checkSquare,
      selected: null,
      legalTargets: [],
      arrows: graded && ply.cls !== 'best' ? [{ from: ply.best.from, to: ply.best.to, color: HINT_ARROW_COLOR }] : []
    });
    this.ui.renderReview(review.record, review.analysis, review.index, review.positions.length - 2);
    const level = DIFFICULTY_NAMES[review.record.difficulty];
    const outcome = { win: 'win', loss: 'loss', draw: 'draw' }[review.record.result];
    this.ui.renderStatus(`Reviewing your ${outcome} vs the ${level} AI`, 'review');
  }

  leaveReview() {
    if (this.review) this.review.cancelled = true;
    this.review = null;
    this.mode = 'play';
  }

  exitReview() {
    if (this.mode !== 'review') return;
    this.leaveReview();
    this.renderLive();
    this.ui.switchTab('game');
  }

  // ---------- history ----------

  refreshHistory() {
    this.games = store.loadGames();
    this.ui.renderHistory(this.games);
    this.ui.renderStats(computeStats(this.games));
  }

  async deleteGame(id) {
    const ok = await this.ui.confirm('Delete this game from your history?', { okLabel: 'Delete', danger: true });
    if (!ok) return;
    if (this.review?.record.id === id) this.exitReview();
    store.deleteGame(id);
    this.refreshHistory();
  }

  async clearAllData() {
    const ok = await this.ui.confirm(
      'Delete all saved games and statistics from this browser? This cannot be undone.',
      { okLabel: 'Delete all', danger: true }
    );
    if (!ok) return;
    if (this.mode === 'review') this.exitReview();
    store.clearGames();
    this.refreshHistory();
    this.ui.toast('History and stats cleared');
  }

  async copyPgn(id) {
    const record = this.games.find((game) => game.id === id);
    if (!record) return;
    const chess = new Chess();
    const date = new Date(record.startedAt);
    chess.setHeader('Event', 'Casual game vs AI');
    chess.setHeader('Date', `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`);
    chess.setHeader('White', 'You');
    chess.setHeader('Black', `AI (${DIFFICULTY_NAMES[record.difficulty]})`);
    chess.setHeader('Result', RESULT_HEADERS[record.result]);
    record.moves.forEach((san) => chess.move(san));
    try {
      await navigator.clipboard.writeText(chess.pgn());
      this.ui.toast('PGN copied to clipboard');
    } catch {
      this.ui.toast('Could not access the clipboard');
    }
  }

  // ---------- settings ----------

  updateSettings(partial) {
    Object.assign(this.settings, partial);
    store.saveSettings(this.settings);
    this.scene.applyPrefs(this.settings);
    this.ui.renderSettings(this.settings);
    this.setCoach(this.coachTips);
    if (this.mode === 'review') this.renderReview();
    else this.renderLive();
  }

  // ---------- rendering ----------

  setCoach(tips) {
    this.coachTips = tips.filter(Boolean);
    this.ui.showCoach(this.coachTips, this.settings.coachEnabled);
  }

  liveState() {
    const history = this.chess.history({ verbose: true });
    const last = history[history.length - 1];
    const targets = new Map();
    for (const move of this.legalMoves) {
      targets.set(move.to, { to: move.to, capture: Boolean(move.captured) });
    }
    return {
      board: this.chess.board(),
      lastMove: last ? { from: last.from, to: last.to } : null,
      lastMoveColor: null,
      checkSquare: this.chess.inCheck() ? this.chess.findPiece({ type: 'k', color: this.chess.turn() })[0] : null,
      selected: this.selected,
      legalTargets: [...targets.values()],
      arrows: this.hintArrow ? [this.hintArrow] : []
    };
  }

  renderLive() {
    if (this.mode !== 'play') {
      this.renderControls();
      return;
    }
    if (!this.animating) this.scene.drawState(this.liveState());
    this.renderMoveList();
    this.renderStatus();
    this.renderControls();
  }

  renderMoveList() {
    this.ui.renderMoves(this.chess.history());
  }

  renderStatus() {
    if (this.finished) {
      const { result, reason } = this.finished;
      if (result === 'win') return this.ui.renderStatus('You won by checkmate 🎉', 'win');
      if (result === 'loss') return this.ui.renderStatus(reason === 'resign' ? 'You resigned' : 'Checkmate — the AI wins', 'loss');
      return this.ui.renderStatus(`Draw — ${DRAW_REASONS[reason].split(' — ')[0].toLowerCase()}`, 'draw');
    }
    if (this.aiThinking) return this.ui.renderStatus('AI is thinking…', 'thinking');
    if (this.chess.turn() === 'b') return this.ui.renderStatus('AI to move', '');
    if (this.chess.inCheck()) return this.ui.renderStatus('Your move — you are in check!', 'check');
    return this.ui.renderStatus('Your move (White)', '');
  }

  renderControls() {
    const playing = this.mode === 'play' && !this.finished;
    const hasMoves = this.chess.history().length > 0;
    this.ui.setControls({
      mode: this.mode,
      canUndo: playing && !this.animating && hasMoves,
      canHint: playing && !this.animating && !this.aiThinking && this.chess.turn() === 'w',
      canResign: playing && hasMoves
    });
  }
}
