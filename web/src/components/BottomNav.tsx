import { Swords, Puzzle, Trophy, Sparkles, User } from 'lucide-react';
import type { Language } from '@shatranj/shared';
import { t } from '../i18n/strings';

export type TabId = 'home' | 'puzzle' | 'leaderboard' | 'shop' | 'profile';

interface BottomNavProps {
  active: TabId;
  lang: Language;
  onChange: (tab: TabId) => void;
}

export function BottomNav({ active, lang, onChange }: BottomNavProps) {
  const items: Array<{ id: TabId; label: string; icon: typeof Swords }> = [
    { id: 'home', label: t(lang, 'navHome'), icon: Swords },
    { id: 'puzzle', label: t(lang, 'navPuzzle'), icon: Puzzle },
    { id: 'leaderboard', label: t(lang, 'navRanks'), icon: Trophy },
    { id: 'shop', label: t(lang, 'navShop'), icon: Sparkles },
    { id: 'profile', label: t(lang, 'navProfile'), icon: User },
  ];

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`nav-item ${active === id ? 'active' : ''}`}
          onClick={() => onChange(id)}
          aria-current={active === id ? 'page' : undefined}
        >
          <Icon size={20} strokeWidth={active === id ? 2.4 : 1.9} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
