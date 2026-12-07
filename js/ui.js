// DOM side of the app: side panel, banner, dialogs. Talks to the controller only through its methods.
import { BOARD_THEMES, PIECE_SETS, getBoardColors, getPieceStyle, glyphFor } from './themes.js';
import { MOVE_CLASSES, winChance } from './review.js';
import { formatScore } from './engine.js';
import { escapeHtml, formatDate, DIFFICULTY_NAMES, fullMoves } from './util.js';

const $ = (id) => document.getElementById(id);

const COACH_ICONS = { good: '✅', warn: '⚠️', danger: '⛔', info: '💡', hint: '🧭' };
const RESULT_LABELS = { win: 'Win', loss: 'Loss', draw: 'Draw' };
const REASON_LABELS = {
  checkmate: 'checkmate',
  resign: 'resignation',
  stalemate: 'stalemate',
  insufficient: 'insufficient material',
  threefold: 'threefold repetition',
  fifty: '50-move rule'
};

function moveRows(sanMoves, renderMove) {
  const rows = [];
  for (let i = 0; i < sanMoves.length; i += 2) {
    rows.push(
      `<div class="move-row"><span class="move-no">${i / 2 + 1}.</span>${renderMove(sanMoves[i], i)}${
        i + 1 < sanMoves.length ? renderMove(sanMoves[i + 1], i + 1) : '<span></span>'
      }</div>`
    );
  }
  return rows.join('');
}

export class UI {
  constructor() {
    this.el = {
      status: $('status'),
      difficulty: $('difficulty'),
      btnNew: $('btn-new'),
      btnSettings: $('btn-settings'),
      btnUndo: $('btn-undo'),
      btnHint: $('btn-hint'),
      btnResign: $('btn-resign'),
      playActions: $('play-actions'),
      reviewActions: $('review-actions'),
      rvFirst: $('rv-first'),
      rvPrev: $('rv-prev'),
      rvNext: $('rv-next'),
      rvLast: $('rv-last'),
      rvExit: $('rv-exit'),
      rvPosition: $('rv-position'),
      banner: $('banner'),
      bannerIcon: $('banner-icon'),
      bannerTitle: $('banner-title'),
      bannerSubtitle: $('banner-subtitle'),
      bannerClose: $('banner-close'),
      bannerReview: $('banner-review'),
      bannerNew: $('banner-new'),
      coachSection: $('coach-section'),
      coach: $('coach'),
      moveList: $('move-list'),
      reviewEmpty: $('review-empty'),
      reviewProgress: $('review-progress'),
      reviewProgressPct: $('review-progress-pct'),
      reviewProgressFill: $('review-progress-fill'),
      reviewContent: $('review-content'),
      reviewAccuracy: $('review-accuracy'),
      reviewCounts: $('review-counts'),
      evalGraph: $('eval-graph'),
      reviewCard: $('review-card'),
      reviewMoves: $('review-moves'),
      historyList: $('history-list'),
      statsContent: $('stats-content'),
      settingsDialog: $('settings-dialog'),
      boardThemeOptions: $('board-theme-options'),
      pieceSetOptions: $('piece-set-options'),
      customLight: $('custom-light'),
      customDark: $('custom-dark'),
      customWhitePiece: $('custom-white-piece'),
      customBlackPiece: $('custom-black-piece'),
      optCoords: $('opt-coords'),
      optLegal: $('opt-legal'),
      optLastMove: $('opt-lastmove'),
      optAnimation: $('opt-animation'),
      optCoach: $('opt-coach'),
      optReviewDepth: $('opt-review-depth'),
      btnClearData: $('btn-clear-data'),
      confirmDialog: $('confirm-dialog'),
      confirmMessage: $('confirm-message'),
      confirmOk: $('confirm-ok'),
      toast: $('toast')
    };
    this.tabs = [...document.querySelectorAll('.tab')];
    this.panels = [...document.querySelectorAll('.tab-panel')];
    this.controller = null;
    this.reviewLastIndex = -1;
    this.toastTimer = null;
  }

  bind(controller) {
    this.controller = controller;
    const c = controller;
    const el = this.el;

    el.btnNew.addEventListener('click', () => c.requestNewGame());
    el.btnUndo.addEventListener('click', () => c.undo());
    el.btnHint.addEventListener('click', () => c.hint());
    el.btnResign.addEventListener('click', () => c.requestResign());
    el.difficulty.addEventListener('change', () => c.setDifficulty(Number(el.difficulty.value)));
    el.btnSettings.addEventListener('click', () => el.settingsDialog.showModal());

    for (const tab of this.tabs) {
      tab.addEventListener('click', () => {
        this.switchTab(tab.dataset.tab);
        if (tab.dataset.tab === 'review') c.onReviewTabOpened();
      });
    }

    el.bannerClose.addEventListener('click', () => this.hideBanner());
    el.bannerReview.addEventListener('click', () => c.reviewLastGame());
    el.bannerNew.addEventListener('click', () => c.newGame());

    el.rvFirst.addEventListener('click', () => c.reviewStep('first'));
    el.rvPrev.addEventListener('click', () => c.reviewStep('prev'));
    el.rvNext.addEventListener('click', () => c.reviewStep('next'));
    el.rvLast.addEventListener('click', () => c.reviewStep('last'));
    el.rvExit.addEventListener('click', () => c.exitReview());

    el.reviewMoves.addEventListener('click', (event) => {
      const move = event.target.closest('[data-ply]');
      if (move) c.reviewGoTo(Number(move.dataset.ply));
    });
    el.evalGraph.addEventListener('click', (event) => {
      const rect = el.evalGraph.getBoundingClientRect();
      const ratio = (event.clientX - rect.left) / rect.width;
      c.reviewGoTo(Math.round(ratio * (this.reviewLastIndex + 1)) - 1);
    });
    el.reviewEmpty.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="review-last"]')) c.reviewLastGame();
    });

    el.historyList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const { action, id } = button.dataset;
      if (action === 'review') c.reviewGame(id);
      else if (action === 'pgn') c.copyPgn(id);
      else if (action === 'delete') c.deleteGame(id);
    });

    document.addEventListener('keydown', (event) => {
      if (document.querySelector('dialog[open]') || c.mode !== 'review') return;
      const step = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[event.key];
      if (step) {
        event.preventDefault();
        c.reviewStep(step);
      } else if (event.key === 'Escape') {
        c.exitReview();
      }
    });

    this.bindSettings(c);
  }

  bindSettings(c) {
    const el = this.el;
    el.boardThemeOptions.addEventListener('click', (event) => {
      const option = event.target.closest('[data-theme]');
      if (option) c.updateSettings({ boardTheme: option.dataset.theme });
    });
    el.pieceSetOptions.addEventListener('click', (event) => {
      const option = event.target.closest('[data-set]');
      if (option) c.updateSettings({ pieceSet: option.dataset.set });
    });
    el.customLight.addEventListener('input', () => c.updateSettings({ customLight: el.customLight.value, boardTheme: 'custom' }));
    el.customDark.addEventListener('input', () => c.updateSettings({ customDark: el.customDark.value, boardTheme: 'custom' }));
    el.customWhitePiece.addEventListener('input', () => c.updateSettings({ customWhitePiece: el.customWhitePiece.value, pieceSet: 'custom' }));
    el.customBlackPiece.addEventListener('input', () => c.updateSettings({ customBlackPiece: el.customBlackPiece.value, pieceSet: 'custom' }));
    el.optCoords.addEventListener('change', () => c.updateSettings({ showCoordinates: el.optCoords.checked }));
    el.optLegal.addEventListener('change', () => c.updateSettings({ showLegalMoves: el.optLegal.checked }));
    el.optLastMove.addEventListener('change', () => c.updateSettings({ highlightLastMove: el.optLastMove.checked }));
    el.optAnimation.addEventListener('change', () => c.updateSettings({ animationSpeed: el.optAnimation.value }));
    el.optCoach.addEventListener('change', () => c.updateSettings({ coachEnabled: el.optCoach.checked }));
    el.optReviewDepth.addEventListener('change', () => c.updateSettings({ reviewDepth: Number(el.optReviewDepth.value) }));
    el.btnClearData.addEventListener('click', () => c.clearAllData());
  }

  // ---------- general ----------

  switchTab(name) {
    for (const tab of this.tabs) tab.classList.toggle('active', tab.dataset.tab === name);
    for (const panel of this.panels) panel.hidden = panel.dataset.panel !== name;
  }

  renderStatus(text, tone = '') {
    this.el.status.textContent = text;
    this.el.status.dataset.tone = tone;
  }

  setDifficulty(difficulty) {
    this.el.difficulty.value = String(difficulty);
  }

  setControls({ mode, canUndo, canHint, canResign }) {
    this.el.playActions.hidden = mode === 'review';
    this.el.reviewActions.hidden = mode !== 'review';
    this.el.btnUndo.disabled = !canUndo;
    this.el.btnHint.disabled = !canHint;
    this.el.btnResign.disabled = !canResign;
  }

  toast(message) {
    const toast = this.el.toast;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  confirm(message, { okLabel = 'OK', danger = false } = {}) {
    const dialog = this.el.confirmDialog;
    this.el.confirmMessage.textContent = message;
    this.el.confirmOk.textContent = okLabel;
    this.el.confirmOk.classList.toggle('danger', danger);
    this.el.confirmOk.classList.toggle('primary', !danger);
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    });
  }

  // ---------- game tab ----------

  renderMoves(sanMoves) {
    const list = this.el.moveList;
    if (!sanMoves.length) {
      list.innerHTML = '<p class="empty">No moves yet. You play White — tap or click a piece to begin.</p>';
      return;
    }
    const lastIndex = sanMoves.length - 1;
    list.innerHTML = moveRows(
      sanMoves,
      (san, i) => `<span class="move${i === lastIndex ? ' latest' : ''}">${escapeHtml(san)}</span>`
    );
    list.scrollTop = list.scrollHeight;
  }

  showCoach(tips, enabled) {
    const visible = enabled ? tips : tips.filter((tip) => tip.type === 'hint');
    this.el.coachSection.hidden = visible.length === 0;
    this.el.coach.innerHTML = visible
      .map(
        (tip) => `<div class="coach-tip ${tip.type}">
          <span class="coach-icon">${COACH_ICONS[tip.type] ?? '🎓'}</span>
          <div><strong>${escapeHtml(tip.title)}</strong><p>${escapeHtml(tip.text)}</p></div>
        </div>`
      )
      .join('');
  }

  showBanner({ outcome, icon, title, subtitle, canReview }) {
    const banner = this.el.banner;
    banner.dataset.outcome = outcome;
    this.el.bannerIcon.textContent = icon;
    this.el.bannerTitle.textContent = title;
    this.el.bannerSubtitle.textContent = subtitle;
    this.el.bannerReview.hidden = !canReview;
    banner.hidden = false;
    banner.classList.remove('show');
    void banner.offsetWidth; // restart the entrance animation
    banner.classList.add('show');
  }

  hideBanner() {
    this.el.banner.hidden = true;
  }

  // ---------- history & stats ----------

  renderHistory(games) {
    if (!games.length) {
      this.el.historyList.innerHTML = '<p class="empty">No finished games yet. Every game you finish is saved in this browser.</p>';
      return;
    }
    const items = games.map((game) => {
      const accuracy = game.review?.accuracy != null ? ` · ${game.review.accuracy}% accuracy` : '';
      return `<article class="history-item">
        <span class="result-pill ${game.result}">${RESULT_LABELS[game.result][0]}</span>
        <div class="history-main">
          <div class="history-title">${RESULT_LABELS[game.result]} by ${REASON_LABELS[game.reason]}</div>
          <div class="history-meta">vs ${DIFFICULTY_NAMES[game.difficulty]} AI · ${fullMoves(game.moves.length)} moves${accuracy}</div>
          <div class="history-meta">${formatDate(game.endedAt)}</div>
        </div>
        <div class="history-actions">
          <button class="btn small" data-action="review" data-id="${game.id}" ${game.moves.length ? '' : 'disabled'}>Review</button>
          <button class="btn small ghost" data-action="pgn" data-id="${game.id}" title="Copy PGN">PGN</button>
          <button class="btn small ghost" data-action="delete" data-id="${game.id}" title="Delete game" aria-label="Delete game">✕</button>
        </div>
      </article>`;
    });
    this.el.historyList.innerHTML = `<p class="muted small">${games.length} saved game${games.length === 1 ? '' : 's'}</p>${items.join('')}`;
  }

  renderStats(stats) {
    if (!stats.total) {
      this.el.statsContent.innerHTML = '<p class="empty">Finish a game to start building your statistics.</p>';
      return;
    }
    const pct = (part) => (stats.total ? (part / stats.total) * 100 : 0);
    const card = (label, value, note = '') =>
      `<div class="stat-card"><span class="stat-value">${value}</span><span class="stat-label">${label}</span>${note ? `<span class="stat-note">${note}</span>` : ''}</div>`;
    const rows = Object.entries(stats.byDifficulty)
      .map(([level, r]) => {
        const total = r.w + r.d + r.l;
        const rate = total ? `${Math.round((r.w / total) * 100)}%` : '–';
        return `<tr><td>${DIFFICULTY_NAMES[level]}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${rate}</td></tr>`;
      })
      .join('');

    this.el.statsContent.innerHTML = `
      <div class="result-bar" title="${stats.wins} wins, ${stats.draws} draws, ${stats.losses} losses">
        <span class="win" style="width:${pct(stats.wins)}%"></span>
        <span class="draw" style="width:${pct(stats.draws)}%"></span>
        <span class="loss" style="width:${pct(stats.losses)}%"></span>
      </div>
      <div class="result-legend"><span class="win">${stats.wins} W</span><span class="draw">${stats.draws} D</span><span class="loss">${stats.losses} L</span></div>
      <div class="stat-grid">
        ${card('Games', stats.total)}
        ${card('Win rate', `${stats.winRate}%`)}
        ${card('Current streak', stats.currentStreak, stats.currentStreak >= 2 ? '🔥' : '')}
        ${card('Best streak', stats.bestStreak)}
        ${card('Avg. accuracy', stats.avgAccuracy != null ? `${stats.avgAccuracy}%` : '–', stats.reviewed ? `${stats.reviewed} reviewed` : 'review a game')}
        ${card('Fastest win', stats.fastestWin != null ? `${stats.fastestWin} mv` : '–')}
        ${card('Checkmates', stats.checkmates)}
        ${card('Moves played', stats.movesPlayed)}
        ${card('Hints used', stats.hintsUsed)}
        ${card('Takebacks', stats.takebacks)}
      </div>
      <h3 class="panel-heading">By difficulty</h3>
      <table class="stats-table">
        <thead><tr><th>AI</th><th>W</th><th>D</th><th>L</th><th>Win %</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  // ---------- review tab ----------

  renderReviewEmpty(canReviewLast) {
    this.el.reviewProgress.hidden = true;
    this.el.reviewContent.hidden = true;
    this.el.reviewEmpty.hidden = false;
    this.el.reviewEmpty.innerHTML = canReviewLast
      ? '<p>Your last game is ready to review.</p><button class="btn primary" data-action="review-last">Review last game</button>'
      : '<p>Finish a game, or pick one from History, to review it here.</p>';
  }

  showReviewProgress(fraction) {
    const pct = `${Math.round(fraction * 100)}%`;
    this.el.reviewEmpty.hidden = true;
    this.el.reviewProgress.hidden = false;
    this.el.reviewProgressPct.textContent = pct;
    this.el.reviewProgressFill.style.width = pct;
  }

  renderReview(record, analysis, index, lastIndex) {
    const el = this.el;
    this.reviewLastIndex = lastIndex;
    el.reviewEmpty.hidden = true;
    el.rvFirst.disabled = el.rvPrev.disabled = index < 0;
    el.rvNext.disabled = el.rvLast.disabled = index >= lastIndex;
    el.rvPosition.textContent = index < 0
      ? 'Start'
      : `${Math.floor(index / 2) + 1}${index % 2 === 0 ? '.' : '…'} ${record.moves[index]}`;

    if (!analysis) {
      el.reviewContent.hidden = true;
      return;
    }
    el.reviewProgress.hidden = true;
    el.reviewContent.hidden = false;

    el.reviewAccuracy.textContent = analysis.accuracy != null ? `${analysis.accuracy}%` : '–';
    el.reviewCounts.innerHTML = Object.entries(MOVE_CLASSES)
      .map(([key, info]) => `<span class="class-chip" style="--c:${info.color}"><b>${analysis.counts[key]}</b>${info.label}</span>`)
      .join('');

    this.drawEvalGraph(analysis, index);
    el.reviewCard.innerHTML = this.reviewCardHtml(record, analysis, index, lastIndex);
    el.reviewMoves.innerHTML = moveRows(record.moves, (san, i) => {
      const ply = analysis.plies[i];
      const info = ply.cls ? MOVE_CLASSES[ply.cls] : null;
      const marker = info && ply.cls !== 'best' && ply.cls !== 'good'
        ? `<sup style="color:${info.color}">${info.symbol}</sup>`
        : '';
      const dot = info ? `<i class="dot" style="background:${info.color}"></i>` : '';
      return `<span class="move clickable${i === index ? ' active' : ''}" data-ply="${i}">${dot}${escapeHtml(san)}${marker}</span>`;
    });
    el.reviewMoves.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }

  reviewCardHtml(record, analysis, index, lastIndex) {
    if (index < 0) {
      return '<p class="muted">Starting position. Step through with ◀ ▶ (or the arrow keys). Your moves are graded against the engine; tap any move or the graph to jump there.</p>';
    }
    const ply = analysis.plies[index];
    const label = `${Math.floor(index / 2) + 1}${ply.color === 'w' ? '.' : '…'} ${escapeHtml(ply.san)}`;
    const ending = index === lastIndex
      ? `<p class="rc-ending">Game over: ${RESULT_LABELS[record.result].toLowerCase()} by ${REASON_LABELS[record.reason]}.</p>`
      : '';

    if (ply.color === 'b') {
      return `<div class="rc-head"><span class="rc-move">${label}</span><span class="rc-tag ai">AI move</span></div>
        <p class="muted">Evaluation after this move: <b>${formatScore(ply.evalAfter)}</b></p>${ending}`;
    }
    const info = MOVE_CLASSES[ply.cls];
    const arrowNote = ply.cls !== 'best' ? '<p class="muted small">Green arrow: the engine\'s suggestion.</p>' : '';
    return `<div class="rc-head"><span class="rc-move">${label}</span><span class="rc-tag" style="--c:${info.color}">${info.symbol} ${info.label}</span></div>
      <p>${escapeHtml(ply.note)}</p>${arrowNote}
      <p class="muted">Evaluation after this move: <b>${formatScore(ply.evalAfter)}</b></p>${ending}`;
  }

  drawEvalGraph(analysis, index) {
    const width = 300;
    const height = 80;
    const plies = analysis.plies;
    const count = plies.length;
    const evals = [0, ...plies.map((ply) => ply.evalAfter ?? 0)];
    const points = evals.map((score, i) => [count ? (i / count) * width : 0, height - (winChance(score) / 100) * height]);
    const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const markerX = count ? ((index + 1) / count) * width : 0;
    const dots = plies
      .map((ply, i) => {
        if (!['inaccuracy', 'mistake', 'blunder'].includes(ply.cls)) return '';
        const [x, y] = points[i + 1];
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${MOVE_CLASSES[ply.cls].color}" />`;
      })
      .join('');

    this.el.evalGraph.innerHTML = `
      <rect class="eg-bg" x="0" y="0" width="${width}" height="${height}" />
      <polygon class="eg-area" points="0,${height} ${line} ${width},${height}" />
      <line class="eg-mid" x1="0" y1="${height / 2}" x2="${width}" y2="${height / 2}" />
      <polyline class="eg-line" points="${line}" />
      <line class="eg-marker" x1="${markerX}" y1="0" x2="${markerX}" y2="${height}" />
      ${dots}`;
  }

  // ---------- settings dialog ----------

  renderSettings(settings) {
    const el = this.el;
    const boardColors = getBoardColors(settings);

    el.boardThemeOptions.innerHTML = BOARD_THEMES.map((theme) => {
      const colors = theme.id === 'custom' ? { light: settings.customLight, dark: settings.customDark } : theme;
      return `<button type="button" class="swatch${settings.boardTheme === theme.id ? ' active' : ''}" data-theme="${theme.id}">
        <span class="swatch-preview" style="background: linear-gradient(135deg, ${colors.light} 50%, ${colors.dark} 50%)"></span>
        <span>${theme.name}</span>
      </button>`;
    }).join('');

    el.pieceSetOptions.innerHTML = PIECE_SETS.map((set) => {
      const preview = { ...settings, pieceSet: set.id };
      const glyph = (color, type) => {
        const style = getPieceStyle(preview, color);
        const glow = style.glow ? `text-shadow: 0 0 8px ${style.glow};` : '';
        return `<span class="glyph" style="color:${style.fill}; -webkit-text-stroke:${Math.min(style.strokeThickness, 2)}px ${style.stroke}; ${glow}">${glyphFor(preview, color, type)}</span>`;
      };
      return `<button type="button" class="piece-set${settings.pieceSet === set.id ? ' active' : ''}" data-set="${set.id}">
        <span class="piece-preview" style="background: linear-gradient(90deg, ${boardColors.light} 50%, ${boardColors.dark} 50%)">${glyph('w', 'n')}${glyph('b', 'n')}</span>
        <span>${set.name}</span>
      </button>`;
    }).join('');

    el.customLight.value = settings.customLight;
    el.customDark.value = settings.customDark;
    el.customWhitePiece.value = settings.customWhitePiece;
    el.customBlackPiece.value = settings.customBlackPiece;
    el.optCoords.checked = settings.showCoordinates;
    el.optLegal.checked = settings.showLegalMoves;
    el.optLastMove.checked = settings.highlightLastMove;
    el.optAnimation.value = settings.animationSpeed;
    el.optCoach.checked = settings.coachEnabled;
    el.optReviewDepth.value = String(settings.reviewDepth);
  }
}
