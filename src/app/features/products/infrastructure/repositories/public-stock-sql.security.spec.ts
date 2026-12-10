import { readFileSync } from 'node:fs';

describe('public stock RPC SQL security contracts', () => {
  const singleRpcSql = readFileSync(
    'supabase/migrations/20261209000100_public_stock_rpc.sql',
    'utf8',
  );
  const batchRpcSql = readFileSync(
    'supabase/migrations/20261209000200_public_stock_batch_rpc.sql',
    'utf8',
  );

  it('keeps tenant and activity predicates inside the SECURITY DEFINER function', () => {
    expect(singleRpcSql).toMatch(/SECURITY\s+DEFINER/i);
    expect(singleRpcSql).toMatch(/SET\s+search_path\s*=\s*pg_catalog,\s*public/i);
    expect(singleRpcSql).toMatch(/s\.tenant_id\s*=\s*p\.tenant_id/i);
    expect(singleRpcSql).toMatch(/stock_branch\.tenant_id\s*=\s*p\.tenant_id/i);
    expect(singleRpcSql).toMatch(/stock_branch\.is_active\s*=\s*true/i);
    expect(singleRpcSql).toMatch(/requested_branch\.tenant_id\s*=\s*p\.tenant_id/i);
    expect(singleRpcSql).toMatch(/requested_branch\.is_active\s*=\s*true/i);
    expect(singleRpcSql).toMatch(/p\.is_active\s*=\s*true/i);
    expect(singleRpcSql).toMatch(/p\.deleted_at\s+IS\s+NULL/i);
  });

  it('makes the batch RPC delegate each product to the tenant-filtered function', () => {
    expect(batchRpcSql).toMatch(/SECURITY\s+DEFINER/i);
    expect(batchRpcSql).toMatch(/SET\s+search_path\s*=\s*pg_catalog,\s*public/i);
    expect(batchRpcSql).toMatch(/CROSS\s+JOIN\s+LATERAL\s+public\.get_public_stock\s*\(/i);
    expect(batchRpcSql).toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[\s\S]*FROM\s+PUBLIC/i);
    expect(batchRpcSql).toMatch(/GRANT\s+EXECUTE[\s\S]*TO\s+anon,\s*authenticated/i);
  });
});
