import fs from 'node:fs';

const environmentSource = fs.readFileSync('src/environments/environment.prod.ts', 'utf8');
const url = environmentSource.match(/supabaseUrl:\s*'([^']+)'/)?.[1];
const key = environmentSource.match(/supabaseKey:\s*'([^']+)'/)?.[1];

if (!url || !key) {
  throw new Error('Production Supabase URL/key are not configured in environment.prod.ts');
}

const productId = 'a9115c6c-a257-4e0c-bf61-4bc78d1ac52e';
const branchId = 'de967f68-7b15-44c0-bc98-952ccf06e1e5';

for (const [rpc, body] of [
  ['get_public_stock', { p_product_id: productId, p_branch_id: branchId }],
  ['get_public_stock_batch', { p_product_ids: [productId], p_branch_id: branchId }],
]) {
  const response = await fetch(`${url}/rest/v1/rpc/${rpc}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = await response.text();
  process.stdout.write(`${rpc}: HTTP ${response.status} ${payload}\n`);
}

const productResponse = await fetch(
  `${url}/rest/v1/products?select=id&is_active=eq.true&limit=100`,
  { headers: { apikey: key, Authorization: `Bearer ${key}` } },
);
if (!productResponse.ok) {
  throw new Error(`Could not obtain public product IDs for read-only benchmark: HTTP ${productResponse.status}`);
}
const productIds = (await productResponse.json()).map((row) => row.id);

for (const size of [10, 50, 100]) {
  const ids = productIds.slice(0, size);
  if (ids.length !== size) {
    process.stdout.write(`benchmark ${size}: skipped; public API returned ${ids.length} IDs\n`);
    continue;
  }

  const singleStart = performance.now();
  for (const id of ids) {
    const response = await fetch(`${url}/rest/v1/rpc/get_public_stock`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_product_id: id, p_branch_id: null }),
    });
    if (!response.ok) throw new Error(`single RPC failed: HTTP ${response.status}`);
    await response.arrayBuffer();
  }
  const singleMs = performance.now() - singleStart;

  const batchStart = performance.now();
  const batchResponse = await fetch(`${url}/rest/v1/rpc/get_public_stock_batch`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_product_ids: ids, p_branch_id: null }),
  });
  if (!batchResponse.ok) throw new Error(`batch RPC failed: HTTP ${batchResponse.status}`);
  const batchRows = await batchResponse.json();
  const batchMs = performance.now() - batchStart;
  process.stdout.write(
    `benchmark ${size}: single_http_calls=${size}, sequential_ms=${singleMs.toFixed(1)}, batch_http_calls=1, batch_ms=${batchMs.toFixed(1)}, rows=${batchRows.length}\n`,
  );
}
