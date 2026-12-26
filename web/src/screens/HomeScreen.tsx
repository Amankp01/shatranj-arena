import { useEffect, useState } from 'react';
import { Bot, Copy, Link2, Play, Puzzle, Share2, Swords, Users, X } from 'lucide-react';
import {
  BOT_LEVELS,
  TIME_CONTROLS,
  type BotDifficulty,
  type Language,
  type OnlineGameState,
  type PieceColor,
  type TimeControl,
} from '@shatranj/shared';
import { t, type StringKey } from '../i18n/strings';
import { buildInviteLink, haptics, shareTelegramText } from '../telegram/tg';

interface HomeScreenProps {
  lang: Language;
  searching: boolean;
  roomBusy: boolean;
  waitingRoom: OnlineGameState | null;
  activeOnlineGame: OnlineGameState | null;
  onStartComputer: (cfg: { difficulty: BotDifficulty; color: PieceColor | 'random'; timeControlId: TimeControl['id'] }) => void;
  onJoinQueue: (timeControlId: TimeControl['id']) => void;
  onLeaveQueue: () => void;
  onCreateFriendRoom: (timeControlId: TimeControl['id'], color: PieceColor | 'random') => void;
  onJoinFriendRoom: (roomCode: string) => void;
  onCancelFriendRoom: (gameId: string) => void;
  onResumeOnline: () => void;
  onOpenPuzzle: () => void;
}

const DIFF_LABEL: Record<BotDifficulty, StringKey> = {
  easy: 'diffEasy',
  medium: 'diffMedium',
  hard: 'diffHard',
  master: 'diffMaster',
};

export function HomeScreen({
  lang,
  searching,
  roomBusy,
  waitingRoom,
  activeOnlineGame,
  onStartComputer,
  onJoinQueue,
  onLeaveQueue,
  onCreateFriendRoom,
  onJoinFriendRoom,
  onCancelFriendRoom,
  onResumeOnline,
  onOpenPuzzle,
}: HomeScreenProps) {
  const [panel, setPanel] = useState<'none' | 'online' | 'friend' | 'computer'>('none');
  const [tc, setTc] = useState<TimeControl['id']>('3+2');
  const [diff, setDiff] = useState<BotDifficulty>('medium');
  const [color, setColor] = useState<PieceColor | 'random'>('w');
  const [roomInput, setRoomInput] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (waitingRoom && waitingRoom.status === 'waiting') {
      setPanel('none');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [waitingRoom?.id, waitingRoom?.status]);

  const togglePanel = (next: 'online' | 'friend' | 'computer') => {
    haptics.select();
    setPanel((prev) => (prev === next ? 'none' : next));
  };

  return (
    <main className="screen">
      <section className="hero-card">
        <div className="hero-eyebrow">{t(lang, 'heroEyebrow')}</div>
        <h1 className="hero-title">{t(lang, 'heroTitle')}</h1>
        <p className="hero-sub">{t(lang, 'heroSub')}</p>
      </section>

      {activeOnlineGame && activeOnlineGame.status === 'active' && (
        <button type="button" className="btn btn-gold btn-full" onClick={onResumeOnline}>
          <Play size={16} />
          {t(lang, 'resumeGame')} ({activeOnlineGame.timeControl.label})
        </button>
      )}

      {waitingRoom && waitingRoom.status === 'waiting' && (
        <section className="section-card" style={{ borderColor: 'var(--gold-400)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="spinner" />
              <strong style={{ fontSize: 13 }}>{t(lang, 'waitingFriend')}</strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              aria-label="Cancel room"
              onClick={() => onCancelFriendRoom(waitingRoom.id)}
            >
              <X size={14} />
            </button>
          </div>
          <div className="room-code-box" style={{ marginBottom: 10 }}>{waitingRoom.roomCode}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() => {
                const link = buildInviteLink(waitingRoom.roomCode);
                shareTelegramText(`⚔️ Play me in Shatranj Arena! Room: ${waitingRoom.roomCode}`, link);
              }}
            >
              <Share2 size={13} />
              Share
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const link = buildInviteLink(waitingRoom.roomCode);
                void navigator.clipboard?.writeText(link);
                setCopied('link');
                setTimeout(() => setCopied(null), 1800);
              }}
            >
              <Link2 size={13} />
              {copied === 'link' ? t(lang, 'copied') : 'Link'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(waitingRoom.roomCode);
                setCopied('code');
                setTimeout(() => setCopied(null), 1800);
              }}
            >
              <Copy size={13} />
              {copied === 'code' ? t(lang, 'copied') : 'Code'}
            </button>
          </div>
        </section>
      )}

      <div className="mode-grid">
        <button type="button" className="mode-card featured" onClick={() => togglePanel('online')}>
          <div className="mode-icon">
            <Swords size={22} />
          </div>
          <div style={{ flex: 1 }}>
            <h3>{t(lang, 'modeOnline')}</h3>
            <p>{t(lang, 'modeOnlineDesc')}</p>
          </div>
        </button>

        <button type="button" className="mode-card" onClick={() => togglePanel('computer')}>
          <div className="mode-icon">
            <Bot size={20} />
          </div>
          <div>
            <h3>{t(lang, 'modeComputer')}</h3>
            <p>{t(lang, 'modeComputerDesc')}</p>
          </div>
        </button>

        <button type="button" className="mode-card" onClick={() => togglePanel('friend')}>
          <div className="mode-icon">
            <Users size={20} />
          </div>
          <div>
            <h3>{t(lang, 'modeFriend')}</h3>
            <p>{t(lang, 'modeFriendDesc')}</p>
          </div>
        </button>

        <button type="button" className="mode-card featured" onClick={onOpenPuzzle}>
          <div className="mode-icon">
            <Puzzle size={20} />
          </div>
          <div style={{ flex: 1 }}>
            <h3>{t(lang, 'modePuzzle')}</h3>
            <p>{t(lang, 'modePuzzleDesc')}</p>
          </div>
        </button>
      </div>

      {/* Expandable configuration panels */}
      {panel === 'online' && (
        <section className="section-card">
          <div className="section-label">{t(lang, 'timeControl')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {TIME_CONTROLS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${tc === item.id ? 'active' : ''}`}
                onClick={() => setTc(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {searching ? (
            <button type="button" className="btn btn-danger btn-full" onClick={onLeaveQueue}>
              <span className="spinner" />
              {t(lang, 'searching')} · {t(lang, 'cancelSearch')}
            </button>
          ) : (
            <button type="button" className="btn btn-gold btn-full" onClick={() => onJoinQueue(tc)}>
              <Swords size={16} />
              {t(lang, 'startMatch')} ({tc})
            </button>
          )}
        </section>
      )}

      {panel === 'friend' && (
        <section className="section-card">
          <div className="section-label">{t(lang, 'timeControl')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {TIME_CONTROLS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${tc === item.id ? 'active' : ''}`}
                onClick={() => setTc(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="section-label">{t(lang, 'playAs')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {(['w', 'random', 'b'] as const).map((c) => (
              <button key={c} type="button" className={`chip ${color === c ? 'active' : ''}`} onClick={() => setColor(c)}>
                {c === 'w' ? t(lang, 'colorWhite') : c === 'b' ? t(lang, 'colorBlack') : t(lang, 'colorRandom')}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-gold btn-full"
            style={{ marginBottom: 12 }}
            disabled={roomBusy}
            onClick={() => onCreateFriendRoom(tc, color)}
          >
            {roomBusy ? <span className="spinner" /> : <Users size={16} />}
            {t(lang, 'createRoom')}
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="input-text"
              placeholder={t(lang, 'joinPlaceholder')}
              value={roomInput}
              maxLength={8}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
              style={{ textTransform: 'uppercase', letterSpacing: '0.1em' }}
            />
            <button
              type="button"
              className="btn btn-ghost"
              disabled={roomBusy || roomInput.trim().length < 4}
              onClick={() => onJoinFriendRoom(roomInput.trim())}
            >
              {t(lang, 'joinRoom')}
            </button>
          </div>
        </section>
      )}

      {panel === 'computer' && (
        <section className="section-card">
          <div className="section-label">{t(lang, 'difficulty')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {BOT_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                className={`chip ${diff === lvl.id ? 'active' : ''}`}
                onClick={() => setDiff(lvl.id)}
              >
                <div>{t(lang, DIFF_LABEL[lvl.id])}</div>
                <div style={{ fontSize: 10, opacity: 0.72 }}>{lvl.eloEstimate}</div>
              </button>
            ))}
          </div>
          <div className="section-label">{t(lang, 'playAs')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {(['w', 'random', 'b'] as const).map((c) => (
              <button key={c} type="button" className={`chip ${color === c ? 'active' : ''}`} onClick={() => setColor(c)}>
                {c === 'w' ? t(lang, 'colorWhite') : c === 'b' ? t(lang, 'colorBlack') : t(lang, 'colorRandom')}
              </button>
            ))}
          </div>
          <div className="section-label">{t(lang, 'timeControl')}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {TIME_CONTROLS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${tc === item.id ? 'active' : ''}`}
                onClick={() => setTc(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-gold btn-full"
            onClick={() => onStartComputer({ difficulty: diff, color, timeControlId: tc })}
          >
            <Play size={16} />
            {t(lang, 'startAiGame')}
          </button>
        </section>
      )}
    </main>
  );
}
