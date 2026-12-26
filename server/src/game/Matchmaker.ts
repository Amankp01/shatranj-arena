import type { PlayerSummary, TimeControl } from '@shatranj/shared';

export interface QueueEntry {
  player: PlayerSummary;
  timeControlId: TimeControl['id'];
  joinedAt: number;
}

export class Matchmaker {
  private readonly queues = new Map<TimeControl['id'], QueueEntry[]>();

  enqueue(entry: QueueEntry): [QueueEntry, QueueEntry] | null {
    // Ensure player is not queued in multiple time controls
    this.removeByUserId(entry.player.id);

    const list = this.queues.get(entry.timeControlId) ?? [];
    const now = Date.now();

    // Find closest rating match within expanding window
    let bestIdx = -1;
    let bestDiff = Infinity;

    for (let i = 0; i < list.length; i++) {
      const candidate = list[i];
      if (candidate.player.id === entry.player.id) continue;
      const waitSec = Math.max(0, (now - candidate.joinedAt) / 1000);
      const allowedDiff = Math.min(1200, 150 + waitSec * 30);
      const diff = Math.abs(candidate.player.rating - entry.player.rating);
      if (diff <= allowedDiff && diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const [matched] = list.splice(bestIdx, 1);
      this.queues.set(entry.timeControlId, list);
      return [matched, entry];
    }

    list.push(entry);
    this.queues.set(entry.timeControlId, list);
    return null;
  }

  removeByUserId(userId: string): TimeControl['id'] | null {
    for (const [tc, list] of this.queues) {
      const idx = list.findIndex((e) => e.player.id === userId);
      if (idx >= 0) {
        list.splice(idx, 1);
        return tc;
      }
    }
    return null;
  }

  getWaitingCount(timeControlId: TimeControl['id']): number {
    return this.queues.get(timeControlId)?.length ?? 0;
  }

  getQueueForUser(userId: string): TimeControl['id'] | null {
    for (const [tc, list] of this.queues) {
      if (list.some((e) => e.player.id === userId)) return tc;
    }
    return null;
  }
}
