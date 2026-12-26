import type { BoardTheme, BotLevelConfig, PieceSetConfig, ShopItem, TimeControl } from './types.js';

export const TIME_CONTROLS: readonly TimeControl[] = [
  { id: '1+0', label: '1+0', initialMs: 60_000, incrementMs: 0, category: 'bullet' },
  { id: '3+2', label: '3+2', initialMs: 180_000, incrementMs: 2_000, category: 'blitz' },
  { id: '5+0', label: '5+0', initialMs: 300_000, incrementMs: 0, category: 'blitz' },
  { id: '10+0', label: '10+0', initialMs: 600_000, incrementMs: 0, category: 'rapid' },
] as const;

export const TIME_CONTROL_MAP: Record<TimeControl['id'], TimeControl> = {
  '1+0': TIME_CONTROLS[0],
  '3+2': TIME_CONTROLS[1],
  '5+0': TIME_CONTROLS[2],
  '10+0': TIME_CONTROLS[3],
};

export const BOT_LEVELS: readonly BotLevelConfig[] = [
  { id: 'easy', eloEstimate: 700, skillLevel: 1, depth: 3, moveTimeMs: 220, randomness: 0.35 },
  { id: 'medium', eloEstimate: 1200, skillLevel: 6, depth: 6, moveTimeMs: 420, randomness: 0.1 },
  { id: 'hard', eloEstimate: 1700, skillLevel: 12, depth: 10, moveTimeMs: 750, randomness: 0 },
  { id: 'master', eloEstimate: 2300, skillLevel: 20, depth: 14, moveTimeMs: 1100, randomness: 0 },
] as const;

export const BOARD_THEMES: readonly BoardTheme[] = [
  {
    id: 'royal-walnut',
    lightSquare: '#E7D5B8',
    darkSquare: '#8C6239',
    lastMoveLight: 'rgba(218, 175, 72, 0.50)',
    lastMoveDark: 'rgba(218, 175, 72, 0.45)',
    borderColor: '#C9A24B',
    accentColor: '#E5BE5E',
    starPrice: 0,
    nameKey: 'theme.royalWalnut',
    descKey: 'theme.royalWalnutDesc',
  },
  {
    id: 'obsidian-gold',
    lightSquare: '#474B57',
    darkSquare: '#23262E',
    lastMoveLight: 'rgba(229, 190, 94, 0.45)',
    lastMoveDark: 'rgba(229, 190, 94, 0.40)',
    borderColor: '#E5BE5E',
    accentColor: '#F3D27A',
    starPrice: 75,
    nameKey: 'theme.obsidianGold',
    descKey: 'theme.obsidianGoldDesc',
  },
  {
    id: 'emerald-marble',
    lightSquare: '#E2E8E1',
    darkSquare: '#3F6F5B',
    lastMoveLight: 'rgba(235, 196, 84, 0.52)',
    lastMoveDark: 'rgba(235, 196, 84, 0.44)',
    borderColor: '#D4AF37',
    accentColor: '#5FB08F',
    starPrice: 120,
    nameKey: 'theme.emeraldMarble',
    descKey: 'theme.emeraldMarbleDesc',
  },
] as const;

export const PIECE_SETS: readonly PieceSetConfig[] = [
  {
    id: 'staunton',
    starPrice: 0,
    nameKey: 'piece.staunton',
    descKey: 'piece.stauntonDesc',
  },
  {
    id: 'neo',
    starPrice: 50,
    nameKey: 'piece.neo',
    descKey: 'piece.neoDesc',
  },
] as const;

export const DEFAULT_UNLOCKED_ITEMS = ['board:royal-walnut', 'piece:staunton'] as const;

export const SHOP_ITEMS: readonly ShopItem[] = [
  ...BOARD_THEMES.filter((t) => t.starPrice > 0).map((t) => ({
    id: `board:${t.id}`,
    kind: 'board' as const,
    refId: t.id,
    starPrice: t.starPrice,
    nameKey: t.nameKey,
    descKey: t.descKey,
  })),
  ...PIECE_SETS.filter((p) => p.starPrice > 0).map((p) => ({
    id: `piece:${p.id}`,
    kind: 'piece' as const,
    refId: p.id,
    starPrice: p.starPrice,
    nameKey: p.nameKey,
    descKey: p.descKey,
  })),
];

export const DEFAULT_RATING = 1200;
export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
