import { Router, Request, Response, NextFunction } from 'express';
import express from 'express';

/**
 * Client-side structured logging sink.
 *
 * The browser logger (StructuredLoggerService) POSTs error entries here using
 * `navigator.sendBeacon` with a Blob (application/json) and falls back to
 * `fetch(..., { keepalive: true })`. Before this route existed every logged
 * client error produced a 404 on `/api/logs`, and that 404 was surfaced by the
 * global error interceptor as the generic "server or network error" toast.
 *
 * Rules:
 *  - Always answers 204, even on malformed payloads (fire-and-forget sender).
 *  - Never stores anything in the database; only writes a compact server log.
 *  - Small in-memory rate limit so a broken client cannot flood PM2 logs.
 */
export const logsRoutes = Router();

const MAX_BODY_BYTES = 32 * 1024; // 32 KB per entry
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_ENTRIES = 50;

let windowStart = Date.now();
let windowCount = 0;

function withinRateLimit(): boolean {
  const now = Date.now();
  if (now - windowStart > RATE_WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  windowCount += 1;
  return windowCount <= RATE_MAX_ENTRIES;
}

/**
 * Old cached bundles may send a raw string instead of a JSON Blob, and broken
 * clients may send malformed JSON. We deliberately read the body as raw bytes
 * and decode it by hand: `express.json()` throws a SyntaxError that surfaces as
 * an HTML 400 page, which is unacceptable on a fire-and-forget sink.
 */
const parseRawBody = express.raw({ type: () => true, limit: '128kb' });

function decodeBody(raw: unknown): unknown {
  if (!Buffer.isBuffer(raw) || raw.length === 0) return null;

  const text = raw.toString('utf8').trim();
  if (!text) return null;

  const looksStructured = text.startsWith('{') || text.startsWith('[') || text.startsWith('"');
  if (!looksStructured) return text;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function summarize(payload: unknown): string {
  if (typeof payload === 'string') return payload.slice(0, 500);
  if (!payload || typeof payload !== 'object') return String(payload ?? '');

  const entry = payload as Record<string, unknown>;
  const parts: string[] = [];
  const level = entry['level'];
  const category = entry['category'];
  const message = entry['message'];
  const timestamp = entry['timestamp'];

  if (level !== undefined) parts.push(`level=${String(level)}`);
  if (category !== undefined) parts.push(`category=${String(category)}`);
  if (timestamp !== undefined) parts.push(`at=${String(timestamp)}`);
  if (message !== undefined) parts.push(String(message).slice(0, 400));

  return parts.join(' ') || JSON.stringify(entry).slice(0, 500);
}

logsRoutes.post('/', parseRawBody, (req: Request, res: Response): void => {
  // Fire-and-forget client contract: always acknowledge.
  res.status(204).end();

  const declaredLength = Number(req.headers['content-length'] || 0);
  if (declaredLength > MAX_BODY_BYTES) return;
  if (!withinRateLimit()) return;

  try {
    const text = summarize(decodeBody(req.body));
    if (!text) return;

    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '-';
    console.warn(`[client-log] ${String(ip).split(',')[0].trim()} ${text}`);
  } catch {
    // Logging must never throw.
  }
});

/** Some sendBeacon implementations send an OPTIONS preflight-like probe. */
logsRoutes.options('/', (_req: Request, res: Response): void => {
  res.status(204).end();
});

/**
 * Body-parser failures (payload too large, aborted upload, unsupported
 * encoding) must not leak as HTML error pages: the client ignores them and
 * they only pollute the logs.
 */
logsRoutes.use((_err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
  if (res.headersSent) return;
  res.status(204).end();
});
