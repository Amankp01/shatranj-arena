import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private cleanupTimer: NodeJS.Timeout;

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number,
  ) {
    this.cleanupTimer = setInterval(() => this.prune(), Math.max(windowMs, 30_000));
    this.cleanupTimer.unref?.();
  }

  allow(key: string, now = Date.now()): { ok: boolean; remaining: number; resetAt: number } {
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const bucket: Bucket = { count: 1, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
      return { ok: true, remaining: this.maxRequests - 1, resetAt: bucket.resetAt };
    }
    if (existing.count >= this.maxRequests) {
      return { ok: false, remaining: 0, resetAt: existing.resetAt };
    }
    existing.count += 1;
    return { ok: true, remaining: this.maxRequests - existing.count, resetAt: existing.resetAt };
  }

  private prune() {
    const now = Date.now();
    for (const [k, v] of this.buckets) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
  }
}

export function createHttpRateLimiter(windowMs: number, maxRequests: number) {
  const limiter = new SlidingWindowLimiter(windowMs, maxRequests);
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const result = limiter.allow(ip);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.ok) {
      res.setHeader('Retry-After', String(Math.ceil((result.resetAt - Date.now()) / 1000)));
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  };
}
