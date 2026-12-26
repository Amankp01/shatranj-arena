import type {
  BoardThemeId,
  CompletedGameSummary,
  DailyPuzzle,
  Language,
  LeaderboardEntry,
  OnlineGameState,
  PieceSetId,
  ShopItem,
  UserProfile,
} from '@shatranj/shared';
import { getInitData } from '../telegram/tg';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

function getOrCreateDevUserId(): string {
  if (typeof window !== 'undefined') {
    const qp = new URLSearchParams(window.location.search).get('devUser');
    if (qp && /^\d{1,12}$/.test(qp)) return qp;
  }
  const key = 'shatranj_dev_uid';
  let id = localStorage.getItem(key);
  if (!id || !/^\d+$/.test(id)) {
    id = String(900000000 + Math.floor(Math.random() * 9999999));
    localStorage.setItem(key, id);
  }
  return id;
}

export function getAuthHeaders(): Record<string, string> {
  const initData = getInitData();
  if (initData) {
    return { 'X-Telegram-Init-Data': initData };
  }
  return {
    'X-Dev-User-Id': getOrCreateDevUserId(),
    'X-Dev-User-Name': localStorage.getItem('shatranj_dev_name') || 'Arena Player',
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () => apiFetch<{ user: UserProfile; activeGame: OnlineGameState | null; startParam: string | null }>('/api/me'),
  updatePreferences: (patch: Partial<{ language: Language; boardTheme: BoardThemeId; pieceSet: PieceSetId; soundEnabled: boolean }>) =>
    apiFetch<{ user: UserProfile }>('/api/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getLeaderboard: (scope: 'global' | 'friends') =>
    apiFetch<{ scope: string; entries: LeaderboardEntry[] }>(`/api/leaderboard?scope=${scope}`),
  getMyGames: () => apiFetch<{ games: CompletedGameSummary[] }>('/api/me/games'),
  getGameDetail: (gameId: string) =>
    apiFetch<{ game: { id: string; pgn: string; fen: string; moves: OnlineGameState['moves']; winner: OnlineGameState['winner']; resultReason: string | null } }>(
      `/api/games/${encodeURIComponent(gameId)}`,
    ),
  createRoom: (timeControlId: OnlineGameState['timeControl']['id'], colorPreference: 'w' | 'b' | 'random' = 'random') =>
    apiFetch<{ game: OnlineGameState }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ timeControlId, colorPreference }),
    }),
  joinRoom: (roomCode: string) =>
    apiFetch<{ game: OnlineGameState }>('/api/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ roomCode }),
    }),
  cancelRoom: (gameId: string) =>
    apiFetch<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(gameId)}`, {
      method: 'DELETE',
    }),
  getDailyPuzzle: () =>
    apiFetch<{ puzzle: DailyPuzzle; solved: boolean; puzzleStreak: number; bestPuzzleStreak: number }>('/api/puzzles/daily'),
  submitPuzzleSolve: (puzzleDate: string, movesUci: string[]) =>
    apiFetch<{ ok: boolean; alreadySolved: boolean; puzzleStreak: number; bestPuzzleStreak: number }>('/api/puzzles/solve', {
      method: 'POST',
      body: JSON.stringify({ puzzleDate, movesUci }),
    }),
  getShop: () => apiFetch<{ items: ShopItem[]; starsEnabled: boolean }>('/api/shop'),
  createStarsInvoice: (itemId: string) =>
    apiFetch<{ invoiceUrl?: string; alreadyUnlocked?: boolean; user?: UserProfile; error?: string }>('/api/stars/invoice', {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    }),
};

export function getSocketAuth() {
  const initData = getInitData();
  if (initData) {
    return { initData };
  }
  return {
    devUserId: getOrCreateDevUserId(),
    devName: localStorage.getItem('shatranj_dev_name') || 'Arena Player',
  };
}
