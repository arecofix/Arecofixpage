import { AwsClient } from 'aws4fetch';
import { TrialLogoRateLimiter } from './trial-logo-rate-limiter.js';

export { TrialLogoRateLimiter };

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-client-info, apikey',
  'Access-Control-Max-Age': '86400',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 0. CORS PREFLIGHT
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    // 1. PRESIGNED URL GENERATOR (uploads from frontend)
    if (request.method === 'POST' && url.pathname === '/api/get-upload-url') {
      return await handlePresignedUrl(request, env);
    }

    // Small public-trial logos use the R2 binding directly so uploads are size-bounded.
    if (request.method === 'POST' && url.pathname === '/api/trial-logo') {
      const rateLimitResponse = await checkTrialLogoRateLimit(request, env);
      if (rateLimitResponse) return rateLimitResponse;
      return await handlePublicTrialLogo(request, env);
    }

    // Tenant-scoped product image browser.
    if (request.method === 'GET' && url.pathname === '/api/product-images') {
      return await handleProductImages(request, env);
    }

    // 2. R2 ASSET PROXY — /public-assets/<key>
    // IMPORTANT: This must come before the Supabase proxy check
    if (url.pathname.startsWith('/public-assets/') &&
        (request.method === 'GET' || request.method === 'HEAD')) {
      return await handleR2Assets(request, env, ctx);
    }

    // 3. SUPABASE API CACHE PROXY — /rest/v1/*
    if (url.pathname.startsWith('/rest/v1/') && request.method === 'GET') {
      return await handleSupabaseCacheProxy(request, env, ctx);
    }

    return new Response('Not Found', {
      status: 404,
      headers: { ...CORS_HEADERS, 'Content-Type': 'text/plain' }
    });
  }
};

const TRIAL_LOGO_RATE_LIMIT = 3;
const TRIAL_LOGO_RATE_WINDOW_MS = 60 * 60 * 1000;

async function checkTrialLogoRateLimit(request, env) {
  const ipAddress = request.headers.get('CF-Connecting-IP')?.trim();
  if (!ipAddress || !isValidIpAddress(ipAddress) || !env.TRIAL_LOGO_LIMITER) {
    return jsonResponse({ error: 'Trial logo rate limiting is not configured' }, 503);
  }

  try {
    const ipDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ipAddress));
    const ipKey = [...new Uint8Array(ipDigest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const objectId = env.TRIAL_LOGO_LIMITER.idFromName(ipKey);
    const limiter = env.TRIAL_LOGO_LIMITER.get(objectId);
    const decisionResponse = await limiter.fetch(new Request('https://trial-logo-rate-limiter/consume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ now: Date.now(), windowMs: TRIAL_LOGO_RATE_WINDOW_MS, limit: TRIAL_LOGO_RATE_LIMIT }),
    }));
    if (!decisionResponse.ok) throw new Error('Durable Object rejected the rate-limit request');
    const decision = await decisionResponse.json();

    if (decision.allowed) return null;
    const retryAfter = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
    return jsonResponse(
      { error: 'Trial logo upload rate limit exceeded' },
      429,
      { 'Retry-After': String(retryAfter) },
    );
  } catch (error) {
    return jsonResponse({ error: 'Trial logo rate limiting is unavailable' }, 503);
  }
}

async function handleProductImages(request, env) {
  const auth = await resolveProductImageTenant(request, env);
  if (auth.response) return auth.response;

  const url = new URL(request.url);
  const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '50', 10);
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
  const cursor = url.searchParams.get('cursor') || undefined;

  if (cursor && cursor.length > 2048) {
    return jsonResponse({ error: 'Invalid pagination cursor' }, 400);
  }

  try {
    const prefix = `${auth.tenantId}/products/`;
    const result = await env.ASSETS_BUCKET.list({ prefix, limit, cursor });
    const assets = result.objects
      .map((object) => object.key)
      .filter((key) => key.startsWith(prefix) && !key.split('/').includes('..'));

    return jsonResponse({
      assets,
      nextCursor: result.truncated ? result.cursor : null,
      hasMore: Boolean(result.truncated),
    });
  } catch (error) {
    return jsonResponse({ error: 'Could not list product images' }, 502);
  }
}

async function resolveProductImageTenant(request, env) {
  const result = await resolveAuthenticatedProfile(request, env);
  if (result.response) return result;

  const profile = result.profile;
  const allowedRoles = new Set(['admin', 'super_admin', 'tenant_owner', 'branch_admin']);
  if (!allowedRoles.has(profile.role)) {
    return { response: jsonResponse({ error: 'Product image access denied' }, 403) };
  }

  return { tenantId: profile.tenantId };
}

async function resolveAuthenticatedProfile(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!tokenMatch) {
    return { response: jsonResponse({ error: 'Authentication required' }, 401) };
  }

  const supabaseUrl = typeof env.SUPABASE_URL === 'string' ? env.SUPABASE_URL.replace(/\/$/, '') : '';
  const anonKey = typeof env.SUPABASE_ANON_KEY === 'string' ? env.SUPABASE_ANON_KEY : '';
  if (!supabaseUrl || !anonKey) {
    return { response: jsonResponse({ error: 'Storage authorization is not configured' }, 503) };
  }

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${tokenMatch[1]}`,
  };

  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers });
    if (!userResponse.ok) {
      return { response: jsonResponse({ error: 'Invalid or expired session' }, 401) };
    }

    const user = await userResponse.json();
    if (typeof user?.id !== 'string' || !isUuid(user.id)) {
      return { response: jsonResponse({ error: 'Invalid user identity' }, 401) };
    }

    const profileUrl = new URL(`${supabaseUrl}/rest/v1/profiles`);
    profileUrl.searchParams.set('id', `eq.${user.id}`);
    profileUrl.searchParams.set('select', 'tenant_id,role');
    profileUrl.searchParams.set('limit', '1');
    const profileResponse = await fetch(profileUrl, { headers });
    if (!profileResponse.ok) {
      return { response: jsonResponse({ error: 'Could not verify tenant access' }, 403) };
    }

    const profiles = await profileResponse.json();
    const profile = Array.isArray(profiles) ? profiles[0] : undefined;
    const tenantId = profile?.tenant_id;
    if (typeof tenantId !== 'string' || !isUuid(tenantId) || typeof profile?.role !== 'string') {
      return { response: jsonResponse({ error: 'Tenant profile not found' }, 403) };
    }

    return { profile: { tenantId, role: profile.role } };
  } catch (error) {
    return { response: jsonResponse({ error: 'Could not verify tenant access' }, 503) };
  }
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isValidIpAddress(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 45) return false;
  if (isValidIpv4(value)) return true;
  return isValidIpv6(value);
}

function isValidIpv4(value) {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

function isValidIpv6(value) {
  if (!value.includes(':')) return false;

  let candidate = value;
  let embeddedIpv4Groups = 0;
  if (candidate.includes('.')) {
    const lastColon = candidate.lastIndexOf(':');
    if (lastColon === -1 || !isValidIpv4(candidate.slice(lastColon + 1))) return false;
    const prefix = candidate.slice(0, lastColon);
    if (!/^[0-9a-f:]*$/i.test(prefix)) return false;
    candidate = `${prefix}:ipv4`;
    embeddedIpv4Groups = 2;
  } else if (!/^[0-9a-f:]+$/i.test(candidate)) {
    return false;
  }

  const sections = candidate.split('::');
  if (sections.length > 2) return false;
  const head = sections[0] ? sections[0].split(':') : [];
  const tail = sections.length === 2 && sections[1] ? sections[1].split(':') : [];
  const groups = [...head, ...tail];
  const groupCount = groups.length + embeddedIpv4Groups;

  if (sections.length === 2 ? groupCount >= 8 : groupCount !== 8) return false;
  return groups.every((group) => (embeddedIpv4Groups > 0 && group === 'ipv4') || /^[0-9a-f]{1,4}$/i.test(group));
}

function jsonResponse(payload, status = 200, additionalHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
      ...additionalHeaders,
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Handler: R2 Presigned URL for uploads
// ─────────────────────────────────────────────────────────────────────────────
async function handlePresignedUrl(request, env) {
  try {
    const body = await request.json();
    const { fileName, contentType } = body;

    if (typeof fileName !== 'string' || fileName.length > 512 || !isSafeObjectKey(fileName)) {
      return jsonResponse({ error: 'Invalid fileName' }, 400);
    }

    const profile = await resolveAuthenticatedProfile(request, env);
    if (profile.response) return profile.response;

    const ownerTenantId = profile.profile.tenantId;
    const objectTenantId = fileName.split('/')[0];
    const canUploadToTenant = fileName.startsWith(`${ownerTenantId}/`);
    const canUploadAsSuperAdmin = profile.profile.role === 'super_admin' && isUuid(objectTenantId);
    if (!canUploadToTenant && !canUploadAsSuperAdmin) {
      return jsonResponse({ error: 'Storage path is outside the authenticated tenant' }, 403);
    }

    if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_ACCOUNT_ID || !env.R2_BUCKET_NAME) {
      return jsonResponse({ error: 'Storage upload is not configured' }, 503);
    }

    const aws = new AwsClient({
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      service: 's3',
      region: 'auto',
    });

    const encodedKey = fileName.split('/').map(encodeURIComponent).join('/');
    const endpoint =
      `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${encodedKey}`;

    const signedRequest = await aws.sign(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': contentType || 'application/octet-stream' },
      aws: { signQuery: true },
    });

    return jsonResponse({ uploadUrl: signedRequest.url });

  } catch (err) {
    return jsonResponse({ error: 'Could not create storage upload URL' }, 500);
  }
}

async function handlePublicTrialLogo(request, env) {
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  const extensionByType = new Map([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
  ]);
  const extension = extensionByType.get(contentType);
  if (!extension) {
    return jsonResponse({ error: 'Only JPEG, PNG and WebP trial logos are accepted' }, 415);
  }
  if (!env.ASSETS_BUCKET || !request.body) {
    return jsonResponse({ error: 'Trial logo storage is not configured' }, 503);
  }

  const maxBytes = 2 * 1024 * 1024;
  const reader = request.body.getReader();
  const chunks = [];
  let byteLength = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        await reader.cancel();
        return jsonResponse({ error: 'Trial logo exceeds 2 MB' }, 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    return jsonResponse({ error: 'Could not read trial logo' }, 400);
  }

  if (byteLength === 0) return jsonResponse({ error: 'Trial logo is empty' }, 400);

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const key = `public-trials/logos/${crypto.randomUUID()}.${extension}`;
  try {
    await env.ASSETS_BUCKET.put(key, bytes, {
      httpMetadata: { contentType, cacheControl: '31536000' },
    });
    return jsonResponse({ key }, 201);
  } catch (error) {
    return jsonResponse({ error: 'Could not save trial logo' }, 502);
  }
}

function isSafeObjectKey(value) {
  return !value.startsWith('/') &&
    !value.includes('\\') &&
    !value.split('/').some((segment) => !segment || segment === '.' || segment === '..');
}

// ─────────────────────────────────────────────────────────────────────────────
// Handler: Supabase API Cache Proxy (read-through, 5 min TTL)
// ─────────────────────────────────────────────────────────────────────────────
async function handleSupabaseCacheProxy(request, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: 'GET' });

  let response = await cache.match(cacheKey);

  if (!response) {
    const supabaseUrl = new URL(request.url);
    supabaseUrl.hostname = 'jftiyfnnaogmgvksgkbn.supabase.co';

    const supabaseResponse = await fetch(new Request(supabaseUrl.toString(), request));

    if (supabaseResponse.ok) {
      response = new Response(supabaseResponse.body, supabaseResponse);
      response.headers.set('Cache-Control', 'public, s-maxage=300, max-age=300');
      response.headers.set('Access-Control-Allow-Origin', '*');
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    } else {
      // Don't cache errors
      return supabaseResponse;
    }
  } else {
    response = new Response(response.body, response);
    response.headers.set('X-Proxy-Cache', 'HIT');
  }

  return response;
}

// ─────────────────────────────────────────────────────────────────────────────
// Handler: R2 Asset Proxy (read-through, 24h TTL, never caches 404s)
//
// URL format : https://worker.arecofix.com.ar/public-assets/<tenant>/<folder>/<file>
// R2 key     : <tenant>/<folder>/<file>
// ─────────────────────────────────────────────────────────────────────────────
async function handleR2Assets(request, env, ctx) {
  const url = new URL(request.url);

  // Strip leading /public-assets/ to get the R2 object key
  const objectKey = url.pathname.replace(/^\/public-assets\//, '');

  if (!objectKey) {
    return new Response('Missing object key', {
      status: 400,
      headers: { ...CORS_HEADERS, 'Content-Type': 'text/plain' }
    });
  }

  // Check Cloudflare edge cache first (only caches successful responses)
  const cacheKey = new Request(request.url, { method: 'GET' });
  const cachedResponse = await caches.default.match(cacheKey);

  if (cachedResponse) {
    const h = new Headers(cachedResponse.headers);
    h.set('Access-Control-Allow-Origin', '*');
    h.set('X-Proxy-Cache', 'HIT');
    return new Response(cachedResponse.body, { status: cachedResponse.status, headers: h });
  }

  // Fetch object from R2 bucket
  const object = await env.ASSETS_BUCKET.get(objectKey);

  if (object === null) {
    // NEVER cache 404 — objects can be uploaded at any time
    return new Response(`Object Not Found: ${objectKey}`, {
      status: 404,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'text/plain',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('Cache-Control', 'public, s-maxage=86400, max-age=86400, immutable');
  headers.set('Access-Control-Allow-Origin', '*');

  const response = new Response(object.body, { headers });

  // Store in edge cache (non-blocking)
  ctx.waitUntil(caches.default.put(cacheKey, response.clone()));

  return response;
}
