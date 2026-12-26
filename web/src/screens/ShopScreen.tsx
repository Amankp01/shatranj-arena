import { useEffect, useState } from 'react';
import { Check, Star } from 'lucide-react';
import {
  BOARD_THEMES,
  PIECE_SETS,
  type BoardThemeId,
  type Language,
  type PieceSetId,
  type UserProfile,
} from '@shatranj/shared';
import { api } from '../api/client';
import { PieceGlyph } from '../components/PieceSVGs';
import { t, type StringKey } from '../i18n/strings';
import { openStarsInvoice } from '../telegram/tg';

interface ShopScreenProps {
  user: UserProfile;
  lang: Language;
  onEquipBoard: (id: BoardThemeId) => void;
  onEquipPieceSet: (id: PieceSetId) => void;
  onRefreshUser: () => void;
  onToast: (msg: string) => void;
}

export function ShopScreen({
  user,
  lang,
  onEquipBoard,
  onEquipPieceSet,
  onRefreshUser,
  onToast,
}: ShopScreenProps) {
  const [starsEnabled, setStarsEnabled] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);

  useEffect(() => {
    api.getShop()
      .then((res) => setStarsEnabled(res.starsEnabled))
      .catch(() => setStarsEnabled(false));
  }, []);

  async function handleBuy(itemId: string) {
    setBusyItem(itemId);
    try {
      const res = await api.createStarsInvoice(itemId);
      if (res.alreadyUnlocked) {
        onRefreshUser();
        return;
      }
      if (res.invoiceUrl) {
        openStarsInvoice(res.invoiceUrl, (status) => {
          if (status === 'paid') {
            onToast('✨ Unlocked! Thank you for supporting Shatranj Arena.');
            setTimeout(onRefreshUser, 1200);
          }
        });
      }
    } catch (err) {
      onToast((err as Error).message || t(lang, 'starsUnavailable'));
    } finally {
      setBusyItem(null);
    }
  }

  return (
    <main className="screen">
      <div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: 0 }}>{t(lang, 'shopTitle')}</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>{t(lang, 'shopSub')}</p>
      </div>

      {!starsEnabled && (
        <div className="status-banner" style={{ fontSize: 12 }}>
          <span>{t(lang, 'starsUnavailable')}</span>
        </div>
      )}

      <section>
        <div className="section-label">{t(lang, 'boardThemes')}</div>
        <div className="list-stack">
          {BOARD_THEMES.map((theme) => {
            const itemId = `board:${theme.id}`;
            const unlocked = theme.starPrice === 0 || user.unlockedItems.includes(itemId);
            const equipped = user.boardTheme === theme.id;

            return (
              <div key={theme.id} className="list-row">
                <div className="swatch-grid">
                  {Array.from({ length: 16 }).map((_, i) => {
                    const row = Math.floor(i / 4);
                    const col = i % 4;
                    const isLight = (row + col) % 2 === 0;
                    return <div key={i} style={{ background: isLight ? theme.lightSquare : theme.darkSquare }} />;
                  })}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t(lang, theme.nameKey as StringKey)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{t(lang, theme.descKey as StringKey)}</div>
                </div>
                {unlocked ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${equipped ? 'btn-gold' : 'btn-ghost'}`}
                    onClick={() => onEquipBoard(theme.id)}
                    disabled={equipped}
                  >
                    {equipped ? <Check size={13} /> : null}
                    {equipped ? t(lang, 'equipped') : t(lang, 'equip')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    disabled={busyItem === itemId}
                    onClick={() => void handleBuy(itemId)}
                  >
                    <Star size={12} fill="currentColor" />
                    {theme.starPrice}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="section-label">{t(lang, 'pieceSets')}</div>
        <div className="list-stack">
          {PIECE_SETS.map((set) => {
            const itemId = `piece:${set.id}`;
            const unlocked = set.starPrice === 0 || user.unlockedItems.includes(itemId);
            const equipped = user.pieceSet === set.id;

            return (
              <div key={set.id} className="list-row">
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    placeItems: 'center',
                    padding: 4,
                    flexShrink: 0,
                  }}
                >
                  <PieceGlyph code="wK" set={set.id} size={24} />
                  <PieceGlyph code="bN" set={set.id} size={24} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t(lang, set.nameKey as StringKey)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{t(lang, set.descKey as StringKey)}</div>
                </div>
                {unlocked ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${equipped ? 'btn-gold' : 'btn-ghost'}`}
                    onClick={() => onEquipPieceSet(set.id)}
                    disabled={equipped}
                  >
                    {equipped ? <Check size={13} /> : null}
                    {equipped ? t(lang, 'equipped') : t(lang, 'equip')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    disabled={busyItem === itemId}
                    onClick={() => void handleBuy(itemId)}
                  >
                    <Star size={12} fill="currentColor" />
                    {set.starPrice}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
