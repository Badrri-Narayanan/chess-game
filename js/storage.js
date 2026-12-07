// Everything is kept in this browser's localStorage.
const KEYS = {
  settings: 'chess.settings.v1',
  current: 'chess.current.v1',
  games: 'chess.games.v1'
};
const MAX_GAMES = 100;

export const DEFAULT_SETTINGS = {
  difficulty: 2,
  boardTheme: 'wood',
  customLight: '#f0d9b5',
  customDark: '#b58863',
  pieceSet: 'classic',
  customWhitePiece: '#ffffff',
  customBlackPiece: '#1f2937',
  showCoordinates: true,
  showLegalMoves: true,
  highlightLastMove: true,
  animationSpeed: 'normal',
  coachEnabled: true,
  reviewDepth: 2
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Could not save ${key}`, error);
  }
}

export const loadSettings = () => ({ ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) });
export const saveSettings = (settings) => write(KEYS.settings, settings);

export const loadCurrentGame = () => read(KEYS.current, null);
export const saveCurrentGame = (game) => write(KEYS.current, game);
export const clearCurrentGame = () => localStorage.removeItem(KEYS.current);

export const loadGames = () => read(KEYS.games, []);

export function saveGame(record) {
  const games = loadGames();
  const index = games.findIndex((game) => game.id === record.id);
  if (index >= 0) games[index] = record;
  else games.unshift(record);
  write(KEYS.games, games.slice(0, MAX_GAMES));
}

export function deleteGame(id) {
  write(KEYS.games, loadGames().filter((game) => game.id !== id));
}

export const clearGames = () => localStorage.removeItem(KEYS.games);
