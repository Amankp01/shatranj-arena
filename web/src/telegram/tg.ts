/* Official Telegram Mini Apps WebApp helper wrapper */

interface TgSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TgWebApp {
  initData: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
  };
  colorScheme?: 'light' | 'dark';
  themeParams?: Record<string, string | undefined>;
  safeAreaInset?: TgSafeArea;
  contentSafeAreaInset?: TgSafeArea;
  isExpanded?: boolean;
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, callback?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void) => void;
  shareMessage?: (msgId: string) => void;
  BackButton?: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    text: string;
    show: () => void;
    hide: () => void;
    setText: (text: string) => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TgWebApp;
    };
  }
}

export function getTg(): TgWebApp | null {
  return typeof window !== 'undefined' ? (window.Telegram?.WebApp ?? null) : null;
}

export function isInsideTelegram(): boolean {
  const tg = getTg();
  return Boolean(tg && tg.initData && tg.initData.length > 0);
}

export function getInitData(): string {
  return getTg()?.initData ?? '';
}

export function getStartParam(): string | null {
  const tg = getTg();
  if (tg?.initDataUnsafe?.start_param) return tg.initDataUnsafe.start_param;
  if (typeof window !== 'undefined') {
    const p = new URLSearchParams(window.location.search);
    return p.get('tgWebAppStartParam') || p.get('startapp') || p.get('room');
  }
  return null;
}

export function applyThemeFromTelegram() {
  const tg = getTg();
  const root = document.documentElement;
  const scheme = tg?.colorScheme
    ?? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  root.dataset.theme = scheme;

  const tp = tg?.themeParams;
  if (tp) {
    if (tp.bg_color) {
      root.style.setProperty('--tg-bg-color', tp.bg_color);
      // Blend subtly while keeping Shatranj Arena premium aesthetic
      if (scheme === 'dark') {
        root.style.setProperty('--bg-base', '#0c0d11');
      } else {
        root.style.setProperty('--bg-base', tp.bg_color);
      }
    }
    if (tp.text_color && scheme === 'light') {
      root.style.setProperty('--text-primary', tp.text_color);
    }
  }

  // Apply Telegram safe area insets as CSS variables
  const sa = tg?.safeAreaInset;
  const csa = tg?.contentSafeAreaInset;
  if (sa) {
    root.style.setProperty('--tg-safe-area-inset-top', `${sa.top}px`);
    root.style.setProperty('--tg-safe-area-inset-bottom', `${sa.bottom}px`);
    root.style.setProperty('--tg-safe-area-inset-left', `${sa.left}px`);
    root.style.setProperty('--tg-safe-area-inset-right', `${sa.right}px`);
  }
  if (csa) {
    root.style.setProperty('--tg-content-safe-area-inset-top', `${csa.top}px`);
    root.style.setProperty('--tg-content-safe-area-inset-bottom', `${csa.bottom}px`);
  }

  try {
    tg?.setHeaderColor?.(scheme === 'dark' ? '#0c0d11' : '#f4f1ea');
    tg?.setBackgroundColor?.(scheme === 'dark' ? '#0c0d11' : '#f4f1ea');
  } catch {
    // Older Telegram clients ignore color strings
  }
}

export function initTelegramMiniApp(): () => void {
  const tg = getTg();
  applyThemeFromTelegram();

  if (tg) {
    try {
      tg.ready();
      tg.expand();
      // Crucial for chess drag-and-drop: disable vertical swipe-to-close (Bot API 7.7+)
      tg.disableVerticalSwipes?.();
    } catch {
      // Safe fallback outside full WebApp container
    }
  }

  const onTheme = () => applyThemeFromTelegram();
  const onSafeArea = () => applyThemeFromTelegram();
  tg?.onEvent?.('themeChanged', onTheme);
  tg?.onEvent?.('safeAreaChanged', onSafeArea);
  tg?.onEvent?.('contentSafeAreaChanged', onSafeArea);

  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onMq = () => {
    if (!tg?.colorScheme) applyThemeFromTelegram();
  };
  mq.addEventListener('change', onMq);

  return () => {
    tg?.offEvent?.('themeChanged', onTheme);
    tg?.offEvent?.('safeAreaChanged', onSafeArea);
    tg?.offEvent?.('contentSafeAreaChanged', onSafeArea);
    mq.removeEventListener('change', onMq);
  };
}

export const haptics = {
  move: () => getTg()?.HapticFeedback?.impactOccurred('light'),
  capture: () => getTg()?.HapticFeedback?.impactOccurred('medium'),
  check: () => getTg()?.HapticFeedback?.notificationOccurred('warning'),
  win: () => getTg()?.HapticFeedback?.notificationOccurred('success'),
  lose: () => getTg()?.HapticFeedback?.notificationOccurred('error'),
  select: () => getTg()?.HapticFeedback?.selectionChanged(),
};

export function buildInviteLink(roomCode: string): string {
  if (!isInsideTelegram() && typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('room', roomCode);
    return url.toString();
  }
  const bot = import.meta.env.VITE_BOT_USERNAME || 'ShatranjArenaBot';
  const shortName = import.meta.env.VITE_MINI_APP_SHORT_NAME || '';
  if (shortName) {
    return `https://t.me/${bot}/${shortName}?startapp=room_${encodeURIComponent(roomCode)}`;
  }
  return `https://t.me/${bot}?startapp=room_${encodeURIComponent(roomCode)}`;
}

export function shareTelegramText(text: string, url?: string) {
  const tg = getTg();
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url || `https://t.me/${import.meta.env.VITE_BOT_USERNAME || 'ShatranjArenaBot'}`)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  }
}

export function openStarsInvoice(
  invoiceUrl: string,
  onDone: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void,
) {
  const tg = getTg();
  if (tg?.openInvoice) {
    tg.openInvoice(invoiceUrl, onDone);
  } else {
    window.open(invoiceUrl, '_blank', 'noopener,noreferrer');
    onDone('pending');
  }
}
