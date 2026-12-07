export const BOARD_THEMES = [
  { id: 'mono', name: 'Black & white', light: '#f5f5f5', dark: '#404040' },
  { id: 'wood', name: 'Classic wood', light: '#f0d9b5', dark: '#b58863' },
  { id: 'green', name: 'Tournament', light: '#eeeed2', dark: '#769656' },
  { id: 'ice', name: 'Ice', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'amethyst', name: 'Amethyst', light: '#e9e1f2', dark: '#8e6fb5' },
  { id: 'coral', name: 'Coral', light: '#f5e6d3', dark: '#d27c5c' },
  { id: 'midnight', name: 'Midnight', light: '#9aa5b1', dark: '#3f4a5a' },
  { id: 'custom', name: 'Custom' }
];

// Each side picks outline or solid glyphs, plus fill, stroke and an optional glow.
export const PIECE_SETS = [
  {
    id: 'classic',
    name: 'Classic',
    w: { glyphs: 'outline', fill: '#ffffff', stroke: '#111827', strokeThickness: 4 },
    b: { glyphs: 'solid', fill: '#111827', stroke: '#f3f4f6', strokeThickness: 2.5 }
  },
  {
    id: 'solid',
    name: 'Solid',
    w: { glyphs: 'solid', fill: '#fbfaf5', stroke: '#1f2937', strokeThickness: 3 },
    b: { glyphs: 'solid', fill: '#1f2937', stroke: '#f3f4f6', strokeThickness: 1.5 }
  },
  {
    id: 'marble',
    name: 'Marble',
    w: { glyphs: 'solid', fill: '#f8f4ec', stroke: '#8a6d3b', strokeThickness: 3 },
    b: { glyphs: 'solid', fill: '#3b2f2f', stroke: '#d6c3a3', strokeThickness: 2 }
  },
  {
    id: 'gold',
    name: 'Gold & steel',
    w: { glyphs: 'solid', fill: '#fcd34d', stroke: '#92400e', strokeThickness: 3 },
    b: { glyphs: 'solid', fill: '#334155', stroke: '#cbd5e1', strokeThickness: 2 }
  },
  {
    id: 'neon',
    name: 'Neon',
    w: { glyphs: 'solid', fill: '#e0fbff', stroke: '#0891b2', strokeThickness: 3, glow: '#22d3ee' },
    b: { glyphs: 'solid', fill: '#3b0a2a', stroke: '#f472b6', strokeThickness: 3, glow: '#ec4899' }
  },
  { id: 'custom', name: 'Custom' }
];

const GLYPHS = {
  outline: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  solid: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};
// Variation selector 15 asks for text rendering, so ♟ is not drawn as an emoji.
const TEXT_PRESENTATION = '︎';

function isLight(hex) {
  const value = parseInt(hex.replace('#', ''), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

export function getBoardColors(settings) {
  if (settings.boardTheme === 'custom') return { light: settings.customLight, dark: settings.customDark };
  return BOARD_THEMES.find((theme) => theme.id === settings.boardTheme) ?? BOARD_THEMES[0];
}

export function getPieceStyle(settings, color) {
  if (settings.pieceSet === 'custom') {
    const fill = color === 'w' ? settings.customWhitePiece : settings.customBlackPiece;
    return { glyphs: 'solid', fill, stroke: isLight(fill) ? '#1f2937' : '#f3f4f6', strokeThickness: 2.5 };
  }
  const set = PIECE_SETS.find((candidate) => candidate.id === settings.pieceSet) ?? PIECE_SETS[0];
  return set[color];
}

export function glyphFor(settings, color, type) {
  return GLYPHS[getPieceStyle(settings, color).glyphs][type] + TEXT_PRESENTATION;
}

export const hexToNumber = (hex) => parseInt(hex.replace('#', ''), 16);
