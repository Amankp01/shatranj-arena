import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  CURATED_PUZZLES,
  calculateEloDelta,
  classifyCpLoss,
  getCapturedSummary,
  uciToMove,
} from '@shatranj/shared';
import {
  InitDataValidationError,
  signTelegramInitData,
  validateTelegramInitData,
} from '../auth/telegramAuth.js';
import { GameManager, userToPlayerSummary } from '../game/GameManager.js';
import { createRepository, getRepo } from '../db/repo.js';

test('Telegram initData HMAC validation accepts valid signed data', () => {
  const token = '123456:TEST_BOT_TOKEN_FOR_UNIT_TESTS';
  const now = Math.floor(Date.now() / 1000);
  const initData = signTelegramInitData(
    {
      auth_date: String(now),
      user: JSON.stringify({ id: 420001, first_name: 'Aarav', username: 'aarav_chess' }),
      start_param: 'room_ABCDEF',
    },
    token,
  );

  const result = validateTelegramInitData(initData, token, 3600, now);
  assert.equal(result.user.id, 420001);
  assert.equal(result.user.first_name, 'Aarav');
  assert.equal(result.startParam, 'room_ABCDEF');
});

test('Telegram initData validation rejects tampered user payload', () => {
  const token = '123456:TEST_BOT_TOKEN_FOR_UNIT_TESTS';
  const now = Math.floor(Date.now() / 1000);
  const initData = signTelegramInitData(
    {
      auth_date: String(now),
      user: JSON.stringify({ id: 420001, first_name: 'Aarav' }),
    },
    token,
  );
  const tampered = initData.replace('420001', '999999');
  assert.throws(() => validateTelegramInitData(tampered, token, 3600, now), InitDataValidationError);
});

test('Telegram initData validation rejects expired auth_date', () => {
  const token = '123456:TEST_BOT_TOKEN_FOR_UNIT_TESTS';
  const oldTime = 1_700_000_000;
  const initData = signTelegramInitData(
    {
      auth_date: String(oldTime),
      user: JSON.stringify({ id: 420001, first_name: 'Aarav' }),
    },
    token,
  );
  assert.throws(
    () => validateTelegramInitData(initData, token, 3600, oldTime + 7200),
    InitDataValidationError,
  );
});

test('Elo calculation & cp-loss classifier behave accurately', () => {
  assert.equal(calculateEloDelta(1200, 1200, 1, 20), 12);
  assert.equal(calculateEloDelta(1200, 1200, 0, 20), -12);
  assert.equal(calculateEloDelta(1200, 1200, 0.5, 20), 0);
  assert.ok(calculateEloDelta(1000, 1400, 1, 20) > 18);

  assert.equal(classifyCpLoss(0), 'best');
  assert.equal(classifyCpLoss(50), 'good');
  assert.equal(classifyCpLoss(100), 'inaccuracy');
  assert.equal(classifyCpLoss(200), 'mistake');
  assert.equal(classifyCpLoss(400), 'blunder');
});

test('Captured pieces summary tracks missing pieces and material diff', () => {
  const start = getCapturedSummary('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(start.advantage, 0);
  assert.equal(start.byWhite.length, 0);
  assert.equal(start.byBlack.length, 0);

  const after = getCapturedSummary('rnbqkbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(after.advantage, 1);
  assert.deepEqual(after.byWhite, ['p']);
});

test('Every curated daily puzzle has legal moves and does not start in check', () => {
  for (const puzzle of CURATED_PUZZLES) {
    const chess = new Chess(puzzle.fen);
    assert.equal(chess.isCheck(), false, `Puzzle ${puzzle.id} starts in check`);
    for (const uci of puzzle.solutionUci) {
      const mv = chess.move(uciToMove(uci));
      assert.ok(mv, `Illegal move ${uci} in puzzle ${puzzle.id}`);
    }
    if (puzzle.themes.includes('mateIn1')) {
      assert.equal(chess.isCheckmate(), true, `Puzzle ${puzzle.id} claimed mateIn1 but did not mate`);
    }
  }
});

test('Authoritative GameManager enforces turn order, legality, checkmate, and Elo', async () => {
  createRepository(false);
  const u1 = await getRepo().upsertTelegramUser({ id: 101, first_name: 'White' });
  const u2 = await getRepo().upsertTelegramUser({ id: 102, first_name: 'Black' });
  const p1 = userToPlayerSummary(u1);
  const p2 = userToPlayerSummary(u2);

  const gm = new GameManager({
    onStateChange: () => {},
    onRematchReady: () => {},
  });

  try {
    const game = await gm.createFriendRoom(p1, '3+2', 'w');
    await gm.joinFriendRoom(game.roomCode, p2);

    // Black cannot move first
    await assert.rejects(() => gm.makeMove(game.id, u2.id, 'e7', 'e5'), /Not your turn/);
    // Illegal move rejected
    await assert.rejects(() => gm.makeMove(game.id, u1.id, 'e2', 'e5'), /Illegal move/);

    // Fool's mate: 1. f3 e5 2. g4 Qh4#
    await gm.makeMove(game.id, u1.id, 'f2', 'f3');
    await gm.makeMove(game.id, u2.id, 'e7', 'e5');
    await gm.makeMove(game.id, u1.id, 'g2', 'g4');
    const finalState = await gm.makeMove(game.id, u2.id, 'd8', 'h4');

    assert.equal(finalState.status, 'finished');
    assert.equal(finalState.winner, 'b');
    assert.equal(finalState.resultReason, 'checkmate');
    assert.ok(finalState.ratingDelta && finalState.ratingDelta.black > 0 && finalState.ratingDelta.white < 0);
  } finally {
    gm.stop();
  }
});
