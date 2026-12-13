import { resolveMetricsScope } from './admin-dashboard.routes';

/**
 * `/api/admin/dashboard/metrics` aggregates with the service_role key, so the
 * scope check in `resolveMetricsScope` is the ONLY thing preventing a
 * branch/tenant admin from reading someone else's KPIs.
 */
describe('resolveMetricsScope (metrics endpoint authorization)', () => {
  const TENANT_A = 'aaaaaaaa-1111-4111-8111-111111111111';
  const TENANT_B = 'bbbbbbbb-2222-4222-8222-222222222222';
  const BRANCH_X = 'cccccccc-3333-4333-8333-333333333333';
  const BRANCH_Y = 'dddddddd-4444-4444-8444-444444444444';

  it('lets a super_admin read the whole tenant (no branch = all branches)', () => {
    const scope = resolveMetricsScope({ role: 'super_admin', tenant_id: TENANT_A, branch_id: BRANCH_X }, undefined);

    expect(scope).toEqual({ ok: true, tenantId: TENANT_A, branchId: undefined });
  });

  it('lets a super_admin pick any branch of the tenant', () => {
    const scope = resolveMetricsScope({ role: 'super_admin', tenant_id: TENANT_A }, BRANCH_Y);

    expect(scope).toEqual({ ok: true, tenantId: TENANT_A, branchId: BRANCH_Y });
  });

  it('lets a super_admin target another tenant explicitly', () => {
    const scope = resolveMetricsScope({ role: 'super_admin', tenant_id: TENANT_A }, BRANCH_Y, TENANT_B);

    expect(scope).toEqual({ ok: true, tenantId: TENANT_B, branchId: BRANCH_Y });
  });

  it('pins a branch admin to its own branch even if another one is requested', () => {
    const scope = resolveMetricsScope({ role: 'admin', tenant_id: TENANT_A, branch_id: BRANCH_X }, BRANCH_Y);

    expect(scope).toEqual({ ok: false, status: 403, error: 'No tenés permisos sobre esa sucursal.' });
  });

  it('keeps a branch admin on its own branch when nothing is requested', () => {
    const scope = resolveMetricsScope({ role: 'admin', tenant_id: TENANT_A, branch_id: BRANCH_X });

    expect(scope).toEqual({ ok: true, tenantId: TENANT_A, branchId: BRANCH_X });
  });

  it('lets a tenant-wide admin (no branch) see the whole tenant', () => {
    const scope = resolveMetricsScope({ role: 'admin', tenant_id: TENANT_A, branch_id: null });

    expect(scope).toEqual({ ok: true, tenantId: TENANT_A, branchId: undefined });
  });

  it('rejects a branch admin asking for another tenant', () => {
    const scope = resolveMetricsScope({ role: 'admin', tenant_id: TENANT_A, branch_id: BRANCH_X }, undefined, TENANT_B);

    expect(scope).toEqual({ ok: false, status: 403, error: 'No tenés permisos sobre ese tenant.' });
  });

  it('fails closed when a non-global profile has no tenant', () => {
    const scope = resolveMetricsScope({ role: 'admin', tenant_id: null, branch_id: BRANCH_X });

    expect(scope).toEqual({ ok: false, status: 403, error: 'Tu perfil no tiene un tenant asignado.' });
  });

  it('rejects malformed branch ids instead of forwarding them to the RPC', () => {
    const scope = resolveMetricsScope({ role: 'super_admin', tenant_id: TENANT_A }, 'global');

    expect(scope).toEqual({ ok: false, status: 400, error: 'branch_id inválido.' });
  });

  it('rejects malformed tenant ids', () => {
    const scope = resolveMetricsScope({ role: 'super_admin', tenant_id: TENANT_A }, undefined, 'arecofix');

    expect(scope).toEqual({ ok: false, status: 400, error: 'tenant_id inválido.' });
  });
});
