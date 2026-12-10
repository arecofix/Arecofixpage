/**
 * Strict per-IP fixed-window limiter for public trial-logo uploads.
 * Each hashed IP is routed to one Durable Object, whose SQLite transaction
 * serializes count updates across concurrent requests.
 */
export class TrialLogoRateLimiter {
  constructor(state) {
    this.state = state;
    this.state.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS trial_logo_rate_limit (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        request_count INTEGER NOT NULL
      )`,
    );
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/consume') {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }

    const input = await request.json();
    if (!Number.isSafeInteger(input?.now) || !Number.isSafeInteger(input?.windowMs) ||
        !Number.isSafeInteger(input?.limit) || input.windowMs <= 0 || input.limit <= 0) {
      return Response.json({ error: 'Invalid rate-limit request' }, { status: 400 });
    }

    return Response.json(await this.consume(input.now, input.windowMs, input.limit));
  }

  async consume(now, windowMs, limit) {
    return this.state.storage.transactionSync(() => {
      const rows = this.state.storage.sql
        .exec('SELECT window_started_at, request_count FROM trial_logo_rate_limit WHERE id = 1')
        .toArray();
      const current = rows[0];

      if (!current || now < current.window_started_at || now - current.window_started_at >= windowMs) {
        this.state.storage.sql.exec(
          `INSERT INTO trial_logo_rate_limit (id, window_started_at, request_count)
           VALUES (1, ?, 1)
           ON CONFLICT(id) DO UPDATE SET window_started_at = excluded.window_started_at, request_count = 1`,
          now,
        );
        return { allowed: true, retryAfterMs: windowMs };
      }

      if (current.request_count >= limit) {
        return {
          allowed: false,
          retryAfterMs: Math.max(1, current.window_started_at + windowMs - now),
        };
      }

      this.state.storage.sql.exec(
        'UPDATE trial_logo_rate_limit SET request_count = request_count + 1 WHERE id = 1',
      );
      return { allowed: true, retryAfterMs: Math.max(1, current.window_started_at + windowMs - now) };
    });
  }
}
