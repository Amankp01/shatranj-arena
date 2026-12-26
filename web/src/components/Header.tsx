import { Crown, Volume2, VolumeX, Trophy } from 'lucide-react';
import type { Language } from '@shatranj/shared';
import { t } from '../i18n/strings';

interface HeaderProps {
  lang: Language;
  rating: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onToggleLang: () => void;
}

export function Header({ lang, rating, soundEnabled, onToggleSound, onToggleLang }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark">
          <Crown size={18} strokeWidth={2.3} />
        </div>
        <span className="brand-title">{t(lang, 'appName')}</span>
      </div>
      <div className="header-actions">
        <div className="rating-pill" title="Elo Rating">
          <Trophy size={12} />
          <span>{rating}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleLang}
          aria-label="Toggle language"
        >
          {lang === 'en' ? 'हि' : 'EN'}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleSound}
          aria-label="Toggle sound"
        >
          {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
      </div>
    </header>
  );
}
