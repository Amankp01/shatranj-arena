import { useEffect, useState } from 'react';
import { Flame, Search, Trophy } from 'lucide-react';
import type { CompletedGameSummary, Language, UserProfile } from '@shatranj/shared';
import { api } from '../api/client';
import { t } from '../i18n/strings';

interface ProfileScreenProps {
  user: UserProfile;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onReviewGame: (gameId: string) => void;
}

export function ProfileScreen({ user, lang, onChangeLang, onReviewGame }: ProfileScreenProps) {
  const [games, setGames] = useState<CompletedGameSummary[]>([]);

  useEffect(() => {
    api.getMyGames()
      .then((res) => setGames(res.games))
      .catch(() => setGames([]));
  }, []);

  const total = user.wins + user.losses + user.draws;
  const winRate = total > 0 ? Math.round((user.wins / total) * 100) : 0;

  return (
    <main className="screen">
      <section className="hero-card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div className="avatar" style={{ width: 58, height: 58, fontSize: 20, borderRadius: 16, borderColor: 'var(--gold-400)' }}>
          {user.photoUrl ? <img src={user.photoUrl} alt="" /> : user.firstName.slice(0, 2).toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: 0 }}>
            {user.firstName} {user.lastName ?? ''}
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            {user.username ? `@${user.username}` : `ID ${user.telegramId}`}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <div className="rating-pill"><Trophy size={12} /> {user.rating}</div>
            <div className="rating-pill" style={{ borderColor: 'var(--border-subtle)' }}>
              <Flame size={12} /> {user.puzzleStreak}
            </div>
          </div>
        </div>
      </section>

      <div className="stats-grid">
        <div className="stat-tile">
          <div className="stat-value" style={{ color: 'var(--success)' }}>{user.wins}</div>
          <div className="stat-label">{t(lang, 'wins')} ({winRate}%)</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value" style={{ color: 'var(--danger)' }}>{user.losses}</div>
          <div className="stat-label">{t(lang, 'losses')}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{user.draws}</div>
          <div className="stat-label">{t(lang, 'draws')}</div>
        </div>
      </div>

      <section className="section-card">
        <div className="section-label">{t(lang, 'language')}</div>
        <div className="chip-row">
          <button type="button" className={`chip ${lang === 'en' ? 'active' : ''}`} onClick={() => onChangeLang('en')}>
            English
          </button>
          <button type="button" className={`chip ${lang === 'hi' ? 'active' : ''}`} onClick={() => onChangeLang('hi')}>
            हिन्दी (Hindi)
          </button>
        </div>
      </section>

      <section>
        <div className="section-label" style={{ paddingLeft: 2 }}>{t(lang, 'recentGames')}</div>
        {games.length === 0 ? (
          <div className="section-card" style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
            {t(lang, 'noGamesYet')}
          </div>
        ) : (
          <div className="list-stack">
            {games.map((g) => (
              <div key={g.id} className="list-row">
                <div
                  style={{
                    width: 10,
                    height: 36,
                    borderRadius: 6,
                    background: g.result === 'win' ? 'var(--success)' : g.result === 'loss' ? 'var(--danger)' : 'var(--text-muted)',
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    vs {g.opponentName} ({g.opponentRating})
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    {g.timeControlId} · {g.moveCount} plies · {g.ratingDelta >= 0 ? `+${g.ratingDelta}` : g.ratingDelta}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onReviewGame(g.id)}>
                  <Search size={13} />
                  {t(lang, 'review')}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
