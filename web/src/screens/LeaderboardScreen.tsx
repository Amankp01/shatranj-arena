import { useEffect, useState } from 'react';
import { Flame, Trophy } from 'lucide-react';
import type { Language, LeaderboardEntry } from '@shatranj/shared';
import { api } from '../api/client';
import { t } from '../i18n/strings';

interface LeaderboardScreenProps {
  lang: Language;
  myUserId: string;
}

export function LeaderboardScreen({ lang, myUserId }: LeaderboardScreenProps) {
  const [scope, setScope] = useState<'global' | 'friends'>('global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.getLeaderboard(scope)
      .then((res) => setEntries(res.entries))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [scope]);

  return (
    <main className="screen">
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: 0 }}>{t(lang, 'leaderboardTitle')}</h1>

      <div className="chip-row">
        <button type="button" className={`chip ${scope === 'global' ? 'active' : ''}`} onClick={() => setScope('global')}>
          {t(lang, 'tabGlobal')}
        </button>
        <button type="button" className={`chip ${scope === 'friends' ? 'active' : ''}`} onClick={() => setScope('friends')}>
          {t(lang, 'tabFriends')}
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'grid', placeItems: 'center', padding: 36 }}>
          <span className="spinner" />
        </div>
      ) : entries.length === 0 ? (
        <div className="section-card" style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
          {scope === 'friends' ? t(lang, 'noFriends') : t(lang, 'noPlayers')}
        </div>
      ) : (
        <div className="list-stack">
          {entries.map((entry) => (
            <div key={entry.id} className={`list-row ${entry.id === myUserId ? 'me' : ''}`}>
              <div className={`rank-badge ${entry.rank <= 3 ? `rank-${entry.rank}` : ''}`}>
                {entry.rank <= 3 ? <Trophy size={16} /> : `#${entry.rank}`}
              </div>
              <div className="avatar">
                {entry.photoUrl ? <img src={entry.photoUrl} alt="" /> : entry.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {entry.displayName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', gap: 8 }}>
                  <span>{entry.wins}W / {entry.losses}L / {entry.draws}D</span>
                  {entry.puzzleStreak > 0 && (
                    <span style={{ color: 'var(--gold-400)', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <Flame size={10} /> {entry.puzzleStreak}
                    </span>
                  )}
                </div>
              </div>
              <div className="rating-pill">{entry.rating}</div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
