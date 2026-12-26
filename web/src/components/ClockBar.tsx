import { formatClock } from '@shatranj/shared';

interface ClockBarProps {
  name: string;
  rating?: number;
  photoUrl?: string | null;
  badgeText?: string;
  capturedPieces: string[];
  materialAdvantage: number;
  timeMs?: number | null;
  isTurn: boolean;
  isConnected?: boolean;
  showClock: boolean;
  isBot?: boolean;
}

const PIECE_UNICODE: Record<string, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
};

export function ClockBar({
  name,
  rating,
  photoUrl,
  badgeText,
  capturedPieces,
  materialAdvantage,
  timeMs,
  isTurn,
  isConnected = true,
  showClock,
  isBot,
}: ClockBarProps) {
  const isLow = typeof timeMs === 'number' && timeMs > 0 && timeMs < 15_000;
  const initials = name.trim().slice(0, 2).toUpperCase() || 'SA';

  return (
    <div className={`clock-bar ${isTurn ? 'active-turn' : ''}`}>
      <div className="player-info">
        <div className="avatar">
          {photoUrl ? (
            <img src={photoUrl} alt="" />
          ) : isBot ? (
            '🤖'
          ) : (
            initials
          )}
        </div>
        <div className="player-meta">
          <div className="player-name">
            {!isBot && <span className={`status-dot ${isConnected ? '' : 'offline'}`} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
            {typeof rating === 'number' && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>({rating})</span>
            )}
            {badgeText && (
              <span style={{ fontSize: 10, color: 'var(--gold-400)', fontWeight: 700 }}>{badgeText}</span>
            )}
          </div>
          <div className="captured-row">
            {capturedPieces.map((p, i) => (
              <span key={`${p}-${i}`}>{PIECE_UNICODE[p] ?? ''}</span>
            ))}
            {materialAdvantage > 0 && <span className="mat-adv">+{materialAdvantage}</span>}
          </div>
        </div>
      </div>

      {showClock && typeof timeMs === 'number' && (
        <div className={`clock-box ${isTurn ? 'running' : ''} ${isLow ? 'low-time' : ''}`}>
          {formatClock(timeMs)}
        </div>
      )}
    </div>
  );
}
