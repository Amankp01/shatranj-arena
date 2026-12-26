import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_RATING,
  DEFAULT_UNLOCKED_ITEMS,
  type BoardThemeId,
  type BotDifficulty,
  type Language,
  type MoveRecord,
  type OnlineGameState,
  type PieceColor,
  type PieceSetId,
  type TimeControl,
  type UserProfile,
} from '@shatranj/shared';
import { api } from './api/client';
import { getArenaSocket } from './api/socket';
import { setSoundEnabled } from './audio/sound';
import { BottomNav, type TabId } from './components/BottomNav';
import { Header } from './components/Header';
import { GameScreen, type LocalGameConfig } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { PuzzleScreen } from './screens/PuzzleScreen';
import { ShopScreen } from './screens/ShopScreen';
import { getStartParam, getTg, initTelegramMiniApp } from './telegram/tg';
import { t } from './i18n/strings';

const FALLBACK_USER: UserProfile = {
  id: 'local-guest',
  telegramId: 0,
  username: null,
  firstName: 'Player',
  lastName: null,
  photoUrl: null,
  rating: DEFAULT_RATING,
  peakRating: DEFAULT_RATING,
  wins: 0,
  losses: 0,
  draws: 0,
  puzzleStreak: 0,
  bestPuzzleStreak: 0,
  lastPuzzleDate: null,
  language: 'en',
  boardTheme: 'royal-walnut',
  pieceSet: 'staunton',
  unlockedItems: [...DEFAULT_UNLOCKED_ITEMS],
  soundEnabled: true,
  createdAt: new Date().toISOString(),
};

type ViewState =
  | { kind: 'tab'; tab: TabId }
  | { kind: 'game-computer'; config: LocalGameConfig }
  | { kind: 'game-online' }
  | { kind: 'game-review'; moves: MoveRecord[] };

export function App() {
  const [user, setUser] = useState<UserProfile>(FALLBACK_USER);
  const [view, setView] = useState<ViewState>({ kind: 'tab', tab: 'home' });
  const [onlineGame, setOnlineGame] = useState<OnlineGameState | null>(null);
  const onlineGameIdRef = useRef<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [roomBusy, setRoomBusy] = useState(false);
  const [socketConnected, setSocketConnected] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    onlineGameIdRef.current = onlineGame?.id ?? null;
  }, [onlineGame?.id]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  // Initialize Telegram WebApp SDK
  useEffect(() => {
    const cleanup = initTelegramMiniApp();
    return cleanup;
  }, []);

  // Sync BackButton with current view (official Telegram BackButton integration)
  useEffect(() => {
    const tg = getTg();
    const bb = tg?.BackButton;
    if (!bb) return;

    const shouldShow = view.kind !== 'tab' || view.tab !== 'home';
    const onBack = () => {
      setView({ kind: 'tab', tab: 'home' });
    };

    if (shouldShow) {
      bb.show();
      bb.onClick(onBack);
    } else {
      bb.hide();
    }
    return () => {
      bb.offClick(onBack);
    };
  }, [view]);

  // Apply sound preference
  useEffect(() => {
    setSoundEnabled(user.soundEnabled);
  }, [user.soundEnabled]);

  const refreshMe = useCallback(async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
      if (res.activeGame) {
        setOnlineGame(res.activeGame);
      }
      return res;
    } catch {
      return null;
    }
  }, []);

  // Bootstrap auth + Socket.IO listeners + startapp deep links
  useEffect(() => {
    const socket = getArenaSocket();

    const onConnect = () => {
      setSocketConnected(true);
      if (onlineGameIdRef.current) {
        socket.emit('game:sync', { gameId: onlineGameIdRef.current });
      }
    };
    const onDisconnect = () => setSocketConnected(false);

    const onSessionReady = (payload: { user: UserProfile; activeGameId: string | null }) => {
      setUser(payload.user);
      if (payload.activeGameId) {
        socket.emit('game:sync', { gameId: payload.activeGameId });
      }
    };

    const onQueueStatus = (payload: { searching: boolean }) => {
      setSearching(payload.searching);
    };

    const onGameState = (state: OnlineGameState) => {
      setOnlineGame(state);
      if (state.status === 'active') {
        setSearching(false);
        setView({ kind: 'game-online' });
      }
      if (state.status === 'finished') {
        void refreshMe();
      }
    };

    const onRematchReady = (payload: { newGameId: string }) => {
      socket.emit('game:sync', { gameId: payload.newGameId });
      setView({ kind: 'game-online' });
    };

    const onGameError = (payload: { message: string }) => {
      showToast(payload.message);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('session:ready', onSessionReady);
    socket.on('queue:status', onQueueStatus);
    socket.on('game:state', onGameState);
    socket.on('game:rematch_ready', onRematchReady);
    socket.on('game:error', onGameError);

    void refreshMe().then((res) => {
      const startParam = res?.startParam || getStartParam();
      if (!startParam) return;
      if (startParam.startsWith('room_') || /^[A-Z0-9]{6}$/i.test(startParam)) {
        const roomCode = startParam.startsWith('room_') ? startParam.slice(5).trim().toUpperCase() : startParam.trim().toUpperCase();
        if (roomCode.length >= 4) {
          void handleJoinFriendRoom(roomCode);
        }
      } else if (startParam === 'puzzle') {
        setView({ kind: 'tab', tab: 'puzzle' });
      } else if (startParam === 'leaderboard') {
        setView({ kind: 'tab', tab: 'leaderboard' });
      } else if (startParam === 'shop') {
        setView({ kind: 'tab', tab: 'shop' });
      }
    });

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('session:ready', onSessionReady);
      socket.off('queue:status', onQueueStatus);
      socket.off('game:state', onGameState);
      socket.off('game:rematch_ready', onRematchReady);
      socket.off('game:error', onGameError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function updatePrefs(patch: Partial<{ language: Language; boardTheme: BoardThemeId; pieceSet: PieceSetId; soundEnabled: boolean }>) {
    setUser((prev) => ({ ...prev, ...patch }));
    try {
      const res = await api.updatePreferences(patch);
      setUser(res.user);
    } catch {
      // Keep optimistic local preference if offline
    }
  }

  function handleStartComputer(cfg: { difficulty: BotDifficulty; color: PieceColor | 'random'; timeControlId: TimeControl['id'] }) {
    const playerColor: PieceColor = cfg.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg.color;
    setView({
      kind: 'game-computer',
      config: { difficulty: cfg.difficulty, playerColor, timeControlId: cfg.timeControlId },
    });
  }

  async function handleCreateFriendRoom(tc: TimeControl['id'], color: PieceColor | 'random') {
    setRoomBusy(true);
    try {
      const res = await api.createRoom(tc, color);
      setOnlineGame(res.game);
      getArenaSocket().emit('game:sync', { gameId: res.game.id });
      showToast(`Room ${res.game.roomCode} ready! Share the code.`);
    } catch (err) {
      showToast((err as Error).message || 'Could not create room. Is the server running?');
    } finally {
      setRoomBusy(false);
    }
  }

  async function handleJoinFriendRoom(roomCode: string) {
    setRoomBusy(true);
    try {
      const res = await api.joinRoom(roomCode.trim().toUpperCase());
      setOnlineGame(res.game);
      getArenaSocket().emit('game:sync', { gameId: res.game.id });
      if (res.game.status === 'active') {
        setView({ kind: 'game-online' });
      }
    } catch (err) {
      showToast((err as Error).message || 'Could not join room.');
    } finally {
      setRoomBusy(false);
    }
  }

  async function handleCancelFriendRoom(gameId: string) {
    try {
      await api.cancelRoom(gameId);
      getArenaSocket().emit('room:cancel', { gameId });
    } catch {
      // Clear local state regardless
    }
    setOnlineGame((prev) => (prev?.id === gameId ? null : prev));
    showToast('Room cancelled.');
  }

  async function handleReviewPastGame(gameId: string) {
    try {
      const res = await api.getGameDetail(gameId);
      if (res.game.moves.length === 0) {
        showToast('No moves recorded for this game.');
        return;
      }
      setView({ kind: 'game-review', moves: res.game.moves });
    } catch (err) {
      showToast((err as Error).message);
    }
  }

  const inGame = view.kind !== 'tab';
  const lang = user.language;
  const socket = getArenaSocket();

  return (
    <div className={`app-shell ${inGame ? 'in-game' : ''}`}>
      {toast && <div className="toast">{toast}</div>}
      {!socketConnected && inGame && view.kind === 'game-online' && (
        <div className="status-banner" style={{ margin: '6px 10px 0' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="spinner" />
            {t(lang, 'reconnecting')}
          </span>
        </div>
      )}

      {!inGame && (
        <Header
          lang={lang}
          rating={user.rating}
          soundEnabled={user.soundEnabled}
          onToggleSound={() => void updatePrefs({ soundEnabled: !user.soundEnabled })}
          onToggleLang={() => void updatePrefs({ language: lang === 'en' ? 'hi' : 'en' })}
        />
      )}

      {view.kind === 'tab' && view.tab === 'home' && (
        <HomeScreen
          lang={lang}
          searching={searching}
          roomBusy={roomBusy}
          waitingRoom={onlineGame?.status === 'waiting' ? onlineGame : null}
          activeOnlineGame={onlineGame?.status === 'active' ? onlineGame : null}
          onStartComputer={handleStartComputer}
          onJoinQueue={(tc) => socket.emit('queue:join', { timeControlId: tc })}
          onLeaveQueue={() => socket.emit('queue:leave')}
          onCreateFriendRoom={(tc, color) => void handleCreateFriendRoom(tc, color)}
          onJoinFriendRoom={(code) => void handleJoinFriendRoom(code)}
          onCancelFriendRoom={(id) => void handleCancelFriendRoom(id)}
          onResumeOnline={() => setView({ kind: 'game-online' })}
          onOpenPuzzle={() => setView({ kind: 'tab', tab: 'puzzle' })}
        />
      )}

      {view.kind === 'tab' && view.tab === 'puzzle' && (
        <PuzzleScreen
          lang={lang}
          boardTheme={user.boardTheme}
          pieceSet={user.pieceSet}
          onStreakUpdate={(puzzleStreak, bestPuzzleStreak) =>
            setUser((prev) => ({ ...prev, puzzleStreak, bestPuzzleStreak }))
          }
        />
      )}

      {view.kind === 'tab' && view.tab === 'leaderboard' && (
        <LeaderboardScreen lang={lang} myUserId={user.id} />
      )}

      {view.kind === 'tab' && view.tab === 'shop' && (
        <ShopScreen
          user={user}
          lang={lang}
          onEquipBoard={(boardTheme) => void updatePrefs({ boardTheme })}
          onEquipPieceSet={(pieceSet) => void updatePrefs({ pieceSet })}
          onRefreshUser={() => void refreshMe()}
          onToast={showToast}
        />
      )}

      {view.kind === 'tab' && view.tab === 'profile' && (
        <ProfileScreen
          user={user}
          lang={lang}
          onChangeLang={(next) => void updatePrefs({ language: next })}
          onReviewGame={(id) => void handleReviewPastGame(id)}
        />
      )}

      {view.kind === 'game-computer' && (
        <GameScreen
          mode="computer"
          user={user}
          lang={lang}
          boardTheme={user.boardTheme}
          pieceSet={user.pieceSet}
          localConfig={view.config}
          onExit={() => setView({ kind: 'tab', tab: 'home' })}
        />
      )}

      {view.kind === 'game-online' && onlineGame && (
        <GameScreen
          mode="online"
          user={user}
          lang={lang}
          boardTheme={user.boardTheme}
          pieceSet={user.pieceSet}
          onlineGame={onlineGame}
          onOnlineMove={(gameId, from, to, promotion) => socket.emit('game:move', { gameId, from, to, promotion })}
          onOnlineResign={(gameId) => socket.emit('game:resign', { gameId })}
          onOnlineDrawOffer={(gameId) => socket.emit('game:draw_offer', { gameId })}
          onOnlineDrawRespond={(gameId, accept) => socket.emit('game:draw_respond', { gameId, accept })}
          onOnlineRematch={(gameId) => socket.emit('game:rematch', { gameId })}
          onExit={() => setView({ kind: 'tab', tab: 'home' })}
        />
      )}

      {view.kind === 'game-review' && (
        <GameScreen
          mode="review-only"
          user={user}
          lang={lang}
          boardTheme={user.boardTheme}
          pieceSet={user.pieceSet}
          reviewMovesSeed={view.moves}
          onExit={() => setView({ kind: 'tab', tab: 'profile' })}
        />
      )}

      {!inGame && (
        <BottomNav
          active={view.tab}
          lang={lang}
          onChange={(tab) => setView({ kind: 'tab', tab })}
        />
      )}
    </div>
  );
}
