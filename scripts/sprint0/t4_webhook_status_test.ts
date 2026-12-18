/**
 * Sprint 0.4 (Medium 4) unit test ? webhook secret/signature status matrix.
 *
 * Loads the REAL Express routers (server/routes/mercadopago.routes.ts and
 * server/routes/academy-subscription.routes.ts) in-process with a temporary
 * in-memory secret. Never reads or writes .env / production environment.
 *
 * Matrix (per endpoint):
 *   secret configured + missing signature  -> 401
 *   secret configured + invalid signature  -> 401
 *   secret configured + valid HMAC-SHA256  -> 200
 *   secret missing                          -> 503 (fail-closed)
 *
 * Run: npx tsx scripts/sprint0/t4_webhook_status_test.ts
 */
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';

const TEST_SECRET = 'sprint0_temp_webhook_secret_unit_test_only';
const DATA_ID = 't4-test-payment';
const REQUEST_ID = 't4-test-request';
const TS = '1766000000';
const PAYLOAD = JSON.stringify({ action: 'payment.created', type: 'payment', data: { id: DATA_ID } });

function sign(dataId: string, requestId: string, ts: string, secret: string): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  return crypto.createHmac('sha256', secret).update(manifest).digest('hex');
}

async function main(): Promise<void> {
  const prevSecret = process.env['MP_WEBHOOK_SECRET'];
  const prevAltSecret = process.env['MERCADOPAGO_WEBHOOK_SECRET'];
  const prevAccess = process.env['MP_ACCESS_TOKEN'];
  delete process.env['MERCADOPAGO_WEBHOOK_SECRET'];
  process.env['MP_ACCESS_TOKEN'] = 'test-token';

  // Prevent background webhook processing from touching the network.
  const realFetch = globalThis.fetch;
  const mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('https://api.mercadopago.com/')) {
      return new Response('{}', { status: 400, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };
  globalThis.fetch = mockFetch;

  const { mercadopagoRoutes } = await import('../../server/routes/mercadopago.routes');
  const { academySubscriptionRoutes } = await import('../../server/routes/academy-subscription.routes');

  const app = express();
  app.use(express.json());
  app.use('/api/mercadopago', mercadopagoRoutes);
  app.use('/api/academy', academySubscriptionRoutes);
  app.use('/api/webhooks/mercadopago-academy', (req, res, next) => {
    req.url = '/webhook';
    academySubscriptionRoutes(req, res, next);
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const base = `http://127.0.0.1:${address.port}`;

  const endpoints = [
    { name: 'academy', url: '/api/webhooks/mercadopago-academy' },
    { name: 'mercadopago', url: '/api/mercadopago/webhook' },
  ];

  const results: Array<{ name: string; ok: boolean; detail: string }> = [];

  async function post(url: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
    const res = await realFetch(`${base}${url}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: PAYLOAD,
    });
    return { status: res.status, body: await res.text() };
  }

  try {
    // With temporary secret configured in process memory
    process.env['MP_WEBHOOK_SECRET'] = TEST_SECRET;
    const validV1 = sign(DATA_ID, REQUEST_ID, TS, TEST_SECRET);
    const invalidV1 = sign(DATA_ID, REQUEST_ID, TS, 'wrong-secret');

    for (const ep of endpoints) {
      const missing = await post(ep.url, { 'x-request-id': REQUEST_ID });
      results.push({
        name: `${ep.name}:secret_set:missing_signature_401`,
        ok: missing.status === 401,
        detail: `http=${missing.status} body=${missing.body.slice(0, 60)}`,
      });

      const invalid = await post(ep.url, {
        'x-request-id': REQUEST_ID,
        'x-signature': `ts=${TS},v1=${invalidV1}`,
      });
      results.push({
        name: `${ep.name}:secret_set:invalid_signature_401`,
        ok: invalid.status === 401,
        detail: `http=${invalid.status} body=${invalid.body.slice(0, 60)}`,
      });

      const valid = await post(ep.url, {
        'x-request-id': REQUEST_ID,
        'x-signature': `ts=${TS},v1=${validV1}`,
      });
      results.push({
        name: `${ep.name}:secret_set:valid_signature_200`,
        ok: valid.status === 200,
        detail: `http=${valid.status} body=${valid.body.slice(0, 60)}`,
      });
    }

    // Secret missing -> 503 fail-closed (in-process env only)
    delete process.env['MP_WEBHOOK_SECRET'];
    delete process.env['MERCADOPAGO_WEBHOOK_SECRET'];
    for (const ep of endpoints) {
      const noSecret = await post(ep.url, {});
      results.push({
        name: `${ep.name}:secret_missing:503`,
        ok: noSecret.status === 503,
        detail: `http=${noSecret.status} body=${noSecret.body.slice(0, 60)}`,
      });
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    globalThis.fetch = realFetch;
    if (prevSecret === undefined) delete process.env['MP_WEBHOOK_SECRET'];
    else process.env['MP_WEBHOOK_SECRET'] = prevSecret;
    if (prevAltSecret === undefined) delete process.env['MERCADOPAGO_WEBHOOK_SECRET'];
    else process.env['MERCADOPAGO_WEBHOOK_SECRET'] = prevAltSecret;
    if (prevAccess === undefined) delete process.env['MP_ACCESS_TOKEN'];
    else process.env['MP_ACCESS_TOKEN'] = prevAccess;
  }

  let passed = 0;
  for (const r of results) {
    if (r.ok) passed += 1;
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.detail}]`);
  }
  console.log(`T4_WEBHOOK_UNIT TOTAL=${results.length} PASS=${passed} FAIL=${results.length - passed}`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('T4_WEBHOOK_UNIT ERROR', err);
  process.exitCode = 1;
});
