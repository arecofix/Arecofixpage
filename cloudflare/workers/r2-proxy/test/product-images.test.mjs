import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker, { TrialLogoRateLimiter } from '../src/index.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createSqliteState() {
  let row;
  return {
    storage: {
      sql: {
        exec(query, ...bindings) {
          if (query.startsWith('SELECT window_started_at')) {
            return { toArray: () => row ? [{ ...row }] : [] };
          }
          if (query.startsWith('INSERT INTO trial_logo_rate_limit')) {
            row = { window_started_at: bindings[0], request_count: 1 };
          } else if (query.startsWith('UPDATE trial_logo_rate_limit')) {
            row.request_count += 1;
          }
          return { toArray: () => [] };
        },
      },
      transactionSync(callback) {
        return callback();
      },
    },
  };
}

function createTrialLogoLimiterNamespace() {
  const instances = new Map();
  return {
    instances,
    idFromName(name) { return name; },
    get(id) {
      if (!instances.has(id)) instances.set(id, new TrialLogoRateLimiter(createSqliteState()));
      return { fetch: (request) => instances.get(id).fetch(request) };
    },
  };
}

function trialLogoRequest(ip = '198.51.100.10') {
  return new Request('https://worker.arecofix.com.ar/api/trial-logo', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', 'CF-Connecting-IP': ip },
    body: new Uint8Array([1, 2, 3]),
  });
}

test('lists product images only from the tenant resolved from the authenticated profile', async () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  let listOptions;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer valid-user-token');
    if (url.endsWith('/auth/v1/user')) {
      return Response.json({ id: 'c9f34b6c-b0da-4c72-8975-3412a55a697f' });
    }
    assert.match(url, /\/rest\/v1\/profiles\?/);
    return Response.json([{ tenant_id: tenantId, role: 'admin' }]);
  };

  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/product-images?tenant_id=other-tenant&limit=500', {
      headers: { Authorization: 'Bearer valid-user-token' },
    }),
    {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'public-test-key',
      ASSETS_BUCKET: {
        async list(options) {
          listOptions = options;
          return {
            objects: [
              { key: `${tenantId}/products/a.webp` },
              { key: 'another-tenant/products/private.webp' },
            ],
            truncated: false,
            cursor: undefined,
          };
        },
      },
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(listOptions, { prefix: `${tenantId}/products/`, limit: 100, cursor: undefined });
  assert.deepEqual(await response.json(), {
    assets: [`${tenantId}/products/a.webp`],
    nextCursor: null,
    hasMore: false,
  });
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});

test('rejects requests without an authenticated session before accessing R2', async () => {
  let bucketAccessed = false;
  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/product-images'),
    {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'public-test-key',
      ASSETS_BUCKET: { async list() { bucketAccessed = true; return { objects: [] }; } },
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 401);
  assert.equal(bucketAccessed, false);
});

test('denies profiles without a product administration role', async () => {
  globalThis.fetch = async (input) => String(input).endsWith('/auth/v1/user')
    ? Response.json({ id: 'c9f34b6c-b0da-4c72-8975-3412a55a697f' })
    : Response.json([{ tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b', role: 'user' }]);
  let bucketAccessed = false;

  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/product-images', {
      headers: { Authorization: 'Bearer valid-user-token' },
    }),
    {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'public-test-key',
      ASSETS_BUCKET: { async list() { bucketAccessed = true; return { objects: [] }; } },
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 403);
  assert.equal(bucketAccessed, false);
});

test('refuses a presigned upload outside the authenticated tenant prefix', async () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  globalThis.fetch = async (input) => String(input).endsWith('/auth/v1/user')
    ? Response.json({ id: 'c9f34b6c-b0da-4c72-8975-3412a55a697f' })
    : Response.json([{ tenant_id: tenantId, role: 'admin' }]);

  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/get-upload-url', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-user-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'another-tenant/products/overwrite.webp',
        contentType: 'image/webp',
      }),
    }),
    {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'public-test-key',
      R2_ACCESS_KEY_ID: 'test-access-key',
      R2_SECRET_ACCESS_KEY: 'test-secret-key',
      R2_ACCOUNT_ID: 'test-account',
      R2_BUCKET_NAME: 'test-bucket',
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Storage path is outside the authenticated tenant' });
});

test('creates a presigned upload URL inside the authenticated tenant prefix', async () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  globalThis.fetch = async (input) => String(input).endsWith('/auth/v1/user')
    ? Response.json({ id: 'c9f34b6c-b0da-4c72-8975-3412a55a697f' })
    : Response.json([{ tenant_id: tenantId, role: 'admin' }]);

  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/get-upload-url', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-user-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: `${tenantId}/products/new-image.webp`,
        contentType: 'image/webp',
      }),
    }),
    {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'public-test-key',
      R2_ACCESS_KEY_ID: 'test-access-key',
      R2_SECRET_ACCESS_KEY: 'test-secret-key',
      R2_ACCOUNT_ID: 'test-account',
      R2_BUCKET_NAME: 'test-bucket',
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(typeof payload.uploadUrl, 'string');
  assert.match(payload.uploadUrl, /^https:\/\/test-account\.r2\.cloudflarestorage\.com\/test-bucket\//);
});

test('does not issue presigned URLs to anonymous callers', async () => {
  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/get-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'another-tenant/products/image.webp', contentType: 'image/webp' }),
    }),
    {},
    { waitUntil() {} },
  );

  assert.equal(response.status, 401);
});

test('writes a random public trial logo key and enforces the 2 MB server-side limit', async () => {
  let stored;
  const env = {
    TRIAL_LOGO_LIMITER: {
      idFromName(name) { return name; },
      get() {
        return { async fetch() { return Response.json({ allowed: true, retryAfterMs: 3600000 }); } };
      },
    },
    ASSETS_BUCKET: {
      async put(key, value, options) {
        stored = { key, value, options };
      },
    },
  };
  const accepted = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/trial-logo', {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'CF-Connecting-IP': '198.51.100.11' },
      body: new Uint8Array([1, 2, 3, 4]),
    }),
    env,
    { waitUntil() {} },
  );

  assert.equal(accepted.status, 201);
  const payload = await accepted.json();
  assert.match(payload.key, /^public-trials\/logos\/[0-9a-f-]+\.png$/i);
  assert.equal(stored.key, payload.key);
  assert.equal(stored.value.byteLength, 4);
  assert.equal(stored.options.httpMetadata.contentType, 'image/png');

  let oversizedWriteAttempted = false;
  const oversized = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/trial-logo', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'CF-Connecting-IP': '198.51.100.12' },
      body: new Uint8Array(2 * 1024 * 1024 + 1),
    }),
    {
      TRIAL_LOGO_LIMITER: env.TRIAL_LOGO_LIMITER,
      ASSETS_BUCKET: { async put() { oversizedWriteAttempted = true; } },
    },
    { waitUntil() {} },
  );

  assert.equal(oversized.status, 413);
  assert.equal(oversizedWriteAttempted, false);
});

test('allows three trial logos per IP, returns 429 on the fourth, and resets after one hour', async () => {
  const originalNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  const limiterNamespace = createTrialLogoLimiterNamespace();
  let writes = 0;
  const env = {
    TRIAL_LOGO_LIMITER: limiterNamespace,
    ASSETS_BUCKET: { async put() { writes += 1; } },
  };

  try {
    for (let count = 0; count < 3; count += 1) {
      const response = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
      assert.equal(response.status, 201);
    }

    const limited = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
    assert.equal(limited.status, 429);
    assert.equal(Number(limited.headers.get('Retry-After')), 3600);
    assert.equal(writes, 3);

    now += 60 * 60 * 1000 - 1;
    const stillLimited = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
    assert.equal(stillLimited.status, 429);
    assert.equal(Number(stillLimited.headers.get('Retry-After')), 1);
    assert.equal(writes, 3);

    now += 1;
    const afterReset = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
    assert.equal(afterReset.status, 201);
    assert.equal(writes, 4);

    for (let count = 0; count < 2; count += 1) {
      const response = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
      assert.equal(response.status, 201);
    }
    const limitedInNewWindow = await worker.fetch(trialLogoRequest(), env, { waitUntil() {} });
    assert.equal(limitedInNewWindow.status, 429);
    assert.equal(writes, 6);
  } finally {
    Date.now = originalNow;
  }
});

test('fails closed when a public trial upload has no Cloudflare client IP', async () => {
  const response = await worker.fetch(
    new Request('https://worker.arecofix.com.ar/api/trial-logo', {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: new Uint8Array([1]),
    }),
    {
      TRIAL_LOGO_LIMITER: createTrialLogoLimiterNamespace(),
      ASSETS_BUCKET: { async put() { assert.fail('must reject before storing'); } },
    },
    { waitUntil() {} },
  );

  assert.equal(response.status, 503);
});

test('fails closed when CF-Connecting-IP is malformed and accepts valid IPv6 clients', async () => {
  const env = {
    TRIAL_LOGO_LIMITER: createTrialLogoLimiterNamespace(),
    ASSETS_BUCKET: { async put() {} },
  };
  for (const malformedIp of [
    'not-an-ip',
    '999.999.999.999',
    '198.51.100.10, 203.0.113.5',
    '2001:db8:::1',
    '2001:db8::1::2',
    'ipv4:1:2:3:4:5:6:7',
  ]) {
    const response = await worker.fetch(trialLogoRequest(malformedIp), {
      ...env,
      ASSETS_BUCKET: { async put() { assert.fail(`must reject before storing IP ${malformedIp}`); } },
    }, { waitUntil() {} });
    assert.equal(response.status, 503);
  }

  const validIpv6 = await worker.fetch(trialLogoRequest('2001:db8::1'), env, { waitUntil() {} });
  assert.equal(validIpv6.status, 201);
  const validIpv4Mapped = await worker.fetch(trialLogoRequest('::ffff:192.0.2.128'), env, { waitUntil() {} });
  assert.equal(validIpv4Mapped.status, 201);
});

test('keeps the trial logo counter across Durable Object cold starts and redeploys', async () => {
  const originalNow = Date.now;
  let now = 5_000_000;
  Date.now = () => now;
  const state = createSqliteState();
  let writes = 0;

  // Simulates a new isolate/Durable Object instance after a cold start or deploy:
  // every request constructs a fresh class instance backed by the same SQLite state.
  const coldStartingNamespace = {
    idFromName(name) { return name; },
    get() {
      return {
        fetch: (request) => new TrialLogoRateLimiter(state).fetch(request),
      };
    },
  };
  const env = {
    TRIAL_LOGO_LIMITER: coldStartingNamespace,
    ASSETS_BUCKET: { async put() { writes += 1; } },
  };

  try {
    for (let count = 0; count < 3; count += 1) {
      const response = await worker.fetch(trialLogoRequest('203.0.113.20'), env, { waitUntil() {} });
      assert.equal(response.status, 201);
    }

    const limitedAfterRestart = await worker.fetch(
      trialLogoRequest('203.0.113.20'),
      env,
      { waitUntil() {} },
    );
    assert.equal(limitedAfterRestart.status, 429);
    assert.equal(Number(limitedAfterRestart.headers.get('Retry-After')), 3600);
    assert.equal(writes, 3);
  } finally {
    Date.now = originalNow;
  }
});
