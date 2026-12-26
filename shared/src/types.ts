export type PieceColor = 'w' | 'b';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type Language = 'en' | 'hi';
export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'master';
export type GameMode = 'computer' | 'online' | 'friend';
export type BoardThemeId = 'royal-walnut' | 'obsidian-gold' | 'emerald-marble';
export type PieceSetId = 'staunton' | 'neo';

export interface TimeControl {
  id: '1+0' | '3+2' | '5+0' | '10+0';
  label: string;
  initialMs: number;
  incrementMs: number;
  category: 'bullet' | 'blitz' | 'rapid';
}

export interface BotLevelConfig {
  id: BotDifficulty;
  eloEstimate: number;
  skillLevel: number; // Stockfish UCI Skill Level (0..20)
  depth: number;
  moveTimeMs: number;
  randomness: number; // 0..1 chance to consider slight sub-optimal line on low tiers
}

export interface BoardTheme {
  id: BoardThemeId;
  lightSquare: string;
  darkSquare: string;
  lastMoveLight: string;
  lastMoveDark: string;
  borderColor: string;
  accentColor: string;
  starPrice: number; // 0 = free
  nameKey: string;
  descKey: string;
}

export interface PieceSetConfig {
  id: PieceSetId;
  starPrice: number; // 0 = free
  nameKey: string;
  descKey: string;
}

export interface UserProfile {
  id: string;
  telegramId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  photoUrl: string | null;
  rating: number;
  peakRating: number;
  wins: number;
  losses: number;
  draws: number;
  puzzleStreak: number;
  bestPuzzleStreak: number;
  lastPuzzleDate: string | null;
  language: Language;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  unlockedItems: string[]; // e.g., ["board:royal-walnut", "piece:staunton", "board:emerald-marble"]
  soundEnabled: boolean;
  createdAt: string;
}

export interface PlayerSummary {
  id: string;
  telegramId: number;
  displayName: string;
  username: string | null;
  photoUrl: string | null;
  rating: number;
}

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  fen: string;
  color: PieceColor;
  captured?: string;
  promotion?: PromotionPiece;
  playedAt: number;
  whiteMs?: number;
  blackMs?: number;
}

export type GameStatus = 'waiting' | 'active' | 'finished' | 'aborted';

export type GameResultReason =
  | 'checkmate'
  | 'resign'
  | 'timeout'
  | 'stalemate'
  | 'repetition'
  | 'fifty_move'
  | 'insufficient_material'
  | 'draw_agreement'
  | 'aborted';

export interface OnlineGameState {
  id: string;
  roomCode: string;
  mode: 'online' | 'friend';
  status: GameStatus;
  timeControl: TimeControl;
  fen: string;
  turn: PieceColor;
  white: PlayerSummary | null;
  black: PlayerSummary | null;
  whiteMs: number;
  blackMs: number;
  serverNow: number;
  lastMoveAt: number | null;
  moves: MoveRecord[];
  winner: PieceColor | 'draw' | null;
  resultReason: GameResultReason | null;
  drawOfferBy: PieceColor | null;
  rematchVotes: PieceColor[];
  ratingDelta?: {
    white: number;
    black: number;
  } | null;
  rated: boolean;
  lastMove: { from: string; to: string } | null;
  inCheck: boolean;
  connected: {
    white: boolean;
    black: boolean;
  };
  nextGameId?: string | null;
}

export interface CompletedGameSummary {
  id: string;
  mode: 'online' | 'friend';
  timeControlId: string;
  opponentName: string;
  opponentRating: number;
  playerColor: PieceColor;
  result: 'win' | 'loss' | 'draw';
  reason: GameResultReason;
  ratingDelta: number;
  moveCount: number;
  pgn: string;
  endedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  telegramId: number;
  displayName: string;
  username: string | null;
  photoUrl: string | null;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  puzzleStreak: number;
}

export interface DailyPuzzle {
  id: string;
  date: string; // YYYY-MM-DD
  rating: number;
  themes: string[];
  fen: string;
  sideToMove: PieceColor;
  /** Solution line in UCI format (e.g. ["g7g8q", "h8g8", "d5f6"]). Even indices are player moves. */
  solutionUci: string[];
  /** Human-friendly hint (source square + short theme tip) */
  hintEn: string;
  hintHi: string;
  titleEn: string;
  titleHi: string;
}

export interface MoveAnalysis {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  color: PieceColor;
  evalBeforeCp: number; // from side-to-move perspective before move
  evalAfterCp: number;  // from same mover's perspective after move
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  cpLoss: number;
  classification: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
}

export interface ShopItem {
  id: string; // e.g. "board:obsidian-gold" | "piece:neo"
  kind: 'board' | 'piece';
  refId: BoardThemeId | PieceSetId;
  starPrice: number;
  nameKey: string;
  descKey: string;
}

export interface ClientToServerEvents {
  'queue:join': (payload: { timeControlId: TimeControl['id'] }) => void;
  'queue:leave': () => void;
  'room:create': (
    payload: { timeControlId: TimeControl['id']; colorPreference?: PieceColor | 'random' },
    ack?: (res: { ok: boolean; game?: OnlineGameState; error?: string }) => void,
  ) => void;
  'room:join': (
    payload: { roomCode: string },
    ack?: (res: { ok: boolean; game?: OnlineGameState; error?: string }) => void,
  ) => void;
  'room:cancel': (payload: { gameId: string }) => void;
  'game:sync': (payload: { gameId: string }) => void;
  'game:move': (payload: { gameId: string; from: string; to: string; promotion?: PromotionPiece }) => void;
  'game:resign': (payload: { gameId: string }) => void;
  'game:draw_offer': (payload: { gameId: string }) => void;
  'game:draw_respond': (payload: { gameId: string; accept: boolean }) => void;
  'game:rematch': (payload: { gameId: string }) => void;
}

export interface ServerToClientEvents {
  'session:ready': (payload: { user: UserProfile; activeGameId: string | null }) => void;
  'queue:status': (payload: { searching: boolean; timeControlId?: TimeControl['id']; playersWaiting?: number }) => void;
  'game:state': (state: OnlineGameState) => void;
  'game:error': (payload: { code: string; message: string }) => void;
  'game:rematch_ready': (payload: { oldGameId: string; newGameId: string; roomCode: string }) => void;
}
