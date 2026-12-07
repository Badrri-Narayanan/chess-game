export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const DIFFICULTY_NAMES = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export const pieceName = (type) => PIECE_NAMES[type] ?? 'piece';

export const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatDate(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const fullMoves = (plyCount) => Math.ceil(plyCount / 2);
