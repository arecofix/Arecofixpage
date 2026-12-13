/**
 * @jest-environment node
 */
import express from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { logsRoutes } from './logs.routes';

/**
 * The client logger is fire-and-forget: a non-204 answer used to be surfaced by
 * the Angular error interceptor as the generic "server error" toast, which is
 * exactly the mobile bug we are fixing. These tests lock the contract:
 *  - JSON blobs and old text/plain bundles are accepted;
 *  - malformed JSON never produces an HTML 4xx;
 *  - oversized bodies are acknowledged, not rejected with a page;
 *  - the global body parser is bypassed (raw text reaches the sink intact).
 */
describe('POST /api/logs', () => {
  let server: Server;
  let baseUrl: string;
  let warnSpy: jest.SpyInstance;

  beforeAll(async () => {
    const app = express();
    // Mirrors server.ts: the sink is mounted BEFORE express.json()
    app.use('/api/logs', logsRoutes);
    app.use(express.json({ limit: '2mb' }));

    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  const post = (body: string, contentType: string) =>
    fetch(`${baseUrl}/api/logs`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    });

  /**
   * Rejecting an oversized body makes Node destroy the socket, so the client can
   * occasionally observe a reset before reading the 204 response. That is a
   * transport detail, not an app contract: retry once before failing.
   */
  const postAllowReset = async (body: string): Promise<number | 'reset'> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await post(body, 'text/plain');
        return res.status;
      } catch {
        if (attempt === 1) return 'reset';
      }
    }
    return 'reset';
  };

  it('accepts a JSON blob with 204 and logs a compact summary', async () => {
    const res = await post(
      JSON.stringify({ level: 'error', category: 'http', message: 'boom' }),
      'application/json',
    );

    expect(res.status).toBe(204);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain('level=error');
    expect(String(warnSpy.mock.calls[0][0])).toContain('boom');
  });

  it('accepts the raw text/plain payload used by older cached bundles', async () => {
    const res = await post('plain beacon string', 'text/plain');

    expect(res.status).toBe(204);
    expect(String(warnSpy.mock.calls[0][0])).toContain('plain beacon string');
  });

  it('accepts a beacon POST without an explicit content-type', async () => {
    const res = await fetch(`${baseUrl}/api/logs`, { method: 'POST', body: 'no-type body' });

    expect(res.status).toBe(204);
  });

  it('answers 204 (not HTML 400) for malformed JSON', async () => {
    const res = await post('{oops:', 'application/json');

    expect(res.status).toBe(204);
    // The raw text is logged instead of throwing and losing the entry.
    expect(String(warnSpy.mock.calls[0][0])).toContain('{oops:');
  });

  it('answers 204 for an empty body', async () => {
    const res = await post('', 'application/json');

    expect(res.status).toBe(204);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('acknowledges oversized payloads without an error page', async () => {
    const status = await postAllowReset('x'.repeat(200_000));

    // Either the 204 acknowledgement or a reset: never an HTML/JSON error body.
    expect(['reset', 204]).toContain(status);
    // Too large to be logged, but still not treated as an app error.
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not log entries above the 32 KB budget', async () => {
    const res = await post('y'.repeat(64_000), 'text/plain');

    expect(res.status).toBe(204);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('answers OPTIONS probes with 204', async () => {
    const res = await fetch(`${baseUrl}/api/logs`, { method: 'OPTIONS' });

    expect(res.status).toBe(204);
  });
});
