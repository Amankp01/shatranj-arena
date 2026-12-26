import React, { useMemo } from 'react';
import type { PieceSetId } from '@shatranj/shared';
import type { PieceRenderObject } from 'react-chessboard';

type PieceCode =
  | 'wP' | 'wN' | 'wB' | 'wR' | 'wQ' | 'wK'
  | 'bP' | 'bN' | 'bB' | 'bR' | 'bQ' | 'bK';

/**
 * Crisp inline SVG chess pieces (2 distinct sets):
 * 1) `staunton`: Classic royal tournament silhouettes
 * 2) `neo`: Sleek modern geometric pieces
 * 100% original openly usable vectors bundled inline — zero external CDN latency.
 */
export function PieceGlyph({ code, set, size }: { code: PieceCode; set: PieceSetId; size?: number | string }) {
  const isWhite = code[0] === 'w';
  const type = code[1];

  const fill = isWhite ? (set === 'neo' ? '#F8F4EA' : '#FFFDF7') : (set === 'neo' ? '#1E2230' : '#1E1A16');
  const stroke = isWhite ? (set === 'neo' ? '#252936' : '#3A2E20') : (set === 'neo' ? '#E7C05D' : '#D9C088');
  const accent = isWhite ? '#D4AF37' : '#E7C05D';

  const sw = set === 'neo' ? 2.4 : 2;
  const s = size ?? '100%';

  if (set === 'neo') {
    return (
      <svg viewBox="0 0 64 64" width={s} height={s} style={{ display: 'block', filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.28))' }}>
        {type === 'P' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <circle cx="32" cy="20" r="9.5" />
            <path d="M24 31h16l5 22H19l5-22z" />
            <rect x="15" y="51" width="34" height="5" rx="2.5" />
          </g>
        )}
        {type === 'R' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <path d="M16 12h8v7h4v-7h8v7h4v-7h8v12l-5 5v18l4 4v5H17v-5l4-4V29l-5-5V12z" />
            <line x1="21" y1="30" x2="43" y2="30" stroke={accent} strokeWidth="2.4" />
          </g>
        )}
        {type === 'N' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <path d="M18 53l3-19 9-12-4-8 10 3 10 9 3 10-7 3-6-5-2 19h13v4H15v-4h3z" />
            <circle cx="36" cy="22" r="2.2" fill={accent} stroke="none" />
          </g>
        )}
        {type === 'B' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <circle cx="32" cy="11" r="4" />
            <path d="M32 15c9 8 13 17 10 27l5 9H17l5-9c-3-10 1-19 10-27z" />
            <line x1="32" y1="24" x2="32" y2="37" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="26" y1="30" x2="38" y2="30" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <rect x="14" y="51" width="36" height="5" rx="2.5" />
          </g>
        )}
        {type === 'Q' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <path d="M12 22l10 13 10-20 10 20 10-13-5 29H17L12 22z" />
            <circle cx="12" cy="18" r="3.5" fill={accent} />
            <circle cx="32" cy="11" r="4" fill={accent} />
            <circle cx="52" cy="18" r="3.5" fill={accent} />
            <rect x="14" y="50" width="36" height="6" rx="2.5" />
          </g>
        )}
        {type === 'K' && (
          <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <path d="M32 7v11M26.5 12h11" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M21 22c5-4 17-4 22 0 6 5 5 17 0 28H21c-5-11-6-23 0-28z" />
            <rect x="14" y="50" width="36" height="6" rx="2.5" />
            <path d="M22 36h20" stroke={accent} strokeWidth="2.4" />
          </g>
        )}
      </svg>
    );
  }

  // Classic Staunton Set
  return (
    <svg viewBox="0 0 64 64" width={s} height={s} style={{ display: 'block', filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.32))' }}>
      {type === 'P' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="19" r="8.5" />
          <path d="M22 30h20c-1 5-3 7-3 12 4 3 8 6 9 11H16c1-5 5-8 9-11 0-5-2-7-3-12z" />
          <rect x="15" y="51" width="34" height="5" rx="2" />
        </g>
      )}
      {type === 'R' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 14h7v6h6v-6h6v6h6v-6h7v10l-5 4v18l5 5v5H16v-5l5-5V28l-5-4V14z" />
          <path d="M21 28h22M21 46h22" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.6" />
          <rect x="14" y="52" width="36" height="4.5" rx="2" />
        </g>
      )}
      {type === 'N' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 52c0-7 6-12 7-18-3-1-6 1-8 0-1-2 0-6 2-8 2-6 5-12 10-15l2-3 4 4c5 0 11 4 13 12 2 8 1 18-1 28H18z" />
          <path d="M23 21l2-2" stroke={stroke} strokeWidth="2" />
          <circle cx="29" cy="19.5" r="1.8" fill={isWhite ? '#3A2E20' : accent} stroke="none" />
          <path d="M19 36c3 1 8 0 10-4" fill="none" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.6" />
          <rect x="14" y="51" width="36" height="5" rx="2" />
        </g>
      )}
      {type === 'B' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="12" r="3.8" />
          <path d="M32 16c9 6 12 15 9 24-1 3-3 5-5 7h-8c-2-2-4-4-5-7-3-9 0-18 9-24z" />
          <path d="M36 22l-9 9" stroke={isWhite ? '#B0905A' : accent} strokeWidth="2" />
          <path d="M24 44h16" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.8" />
          <path d="M16 52c3-3 9-4 16-4s13 1 16 4v4H16v-4z" />
        </g>
      )}
      {type === 'Q' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 22l9 13 5-17 7 15 7-15 5 17 9-13-4 24H15l-4-24z" />
          <circle cx="11" cy="19" r="3" />
          <circle cx="25" cy="14.5" r="3" />
          <circle cx="32" cy="11" r="3.3" />
          <circle cx="39" cy="14.5" r="3" />
          <circle cx="53" cy="19" r="3" />
          <path d="M17 44h30" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.8" />
          <rect x="14" y="48" width="36" height="7" rx="2.5" />
        </g>
      )}
      {type === 'K' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M32 6v12M26 11.5h12" stroke={stroke} strokeWidth="3.2" />
          <path d="M32 19c-4-4-15-4-18 4-3 7 1 15 6 22h24c5-7 9-15 6-22-3-8-14-8-18-4z" />
          <path d="M32 19v25" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.6" />
          <path d="M20 43h24" stroke={isWhite ? '#B0905A' : accent} strokeWidth="1.8" />
          <rect x="14" y="48" width="36" height="7" rx="2.5" />
        </g>
      )}
    </svg>
  );
}

const ALL_CODES: PieceCode[] = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];

export function useCustomPieces(set: PieceSetId): PieceRenderObject {
  return useMemo(() => {
    const pieces: PieceRenderObject = {};
    for (const code of ALL_CODES) {
      pieces[code] = () => (
        <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', padding: '4%' }}>
          <PieceGlyph code={code} set={set} />
        </div>
      );
    }
    return pieces;
  }, [set]);
}
