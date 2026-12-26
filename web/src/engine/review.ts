import { Chess } from 'chess.js';
import {
  STARTING_FEN,
  classifyCpLoss,
  uciToSan,
  type MoveAnalysis,
  type MoveRecord,
} from '@shatranj/shared';
import { getSharedStockfish } from './stockfishWorker';

export interface ReviewSummary {
  analyses: MoveAnalysis[];
  counts: {
    w: { best: number; inaccuracy: number; mistake: number; blunder: number };
    b: { best: number; inaccuracy: number; mistake: number; blunder: number };
  };
}

export async function analyzeGameMoves(
  moves: MoveRecord[],
  onProgress?: (current: number, total: number) => void,
): Promise<ReviewSummary> {
  const engine = getSharedStockfish();
  const analyses: MoveAnalysis[] = [];
  const counts = {
    w: { best: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    b: { best: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
  };

  if (moves.length === 0) {
    return { analyses, counts };
  }

  // Analyze starting FEN once and reuse `after` eval as the next move's `before`
  let prevFen = STARTING_FEN;
  let prevEval = await engine.evaluatePosition(prevFen, 8, 220);

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    onProgress?.(i + 1, moves.length);

    const fenAfter = m.fen;
    const afterEval = await engine.evaluatePosition(fenAfter, 8, 220);

    // afterEval.scoreCp is from opponent's perspective, so negate for the mover
    const evalBeforeCp = prevEval.scoreCp;
    const evalAfterCp = -afterEval.scoreCp;
    const rawLoss = Math.max(0, evalBeforeCp - evalAfterCp);
    const isExactBest = prevEval.bestMoveUci?.toLowerCase() === m.uci.toLowerCase();
    const cpLoss = isExactBest ? 0 : Math.min(2000, rawLoss);

    let classification = isExactBest ? 'best' : classifyCpLoss(cpLoss);
    // Do not mark a forced checkmate as a blunder
    const checkAfter = new Chess(fenAfter);
    if (checkAfter.isCheckmate()) {
      classification = 'best';
    }

    if (classification === 'best') counts[m.color].best += 1;
    if (classification === 'inaccuracy') counts[m.color].inaccuracy += 1;
    if (classification === 'mistake') counts[m.color].mistake += 1;
    if (classification === 'blunder') counts[m.color].blunder += 1;

    analyses.push({
      ply: m.ply,
      san: m.san,
      uci: m.uci,
      fenBefore: prevFen,
      fenAfter,
      color: m.color,
      evalBeforeCp,
      evalAfterCp,
      bestMoveUci: prevEval.bestMoveUci,
      bestMoveSan: uciToSan(prevFen, prevEval.bestMoveUci),
      cpLoss: isExactBest ? 0 : cpLoss,
      classification,
    });

    prevFen = fenAfter;
    prevEval = afterEval;
  }

  return { analyses, counts };
}
