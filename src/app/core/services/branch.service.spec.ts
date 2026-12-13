import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { BranchService } from './branch.service';
import { AuthService } from './auth.service';
import { TenantService } from './tenant.service';
import { BranchRepository } from '../repositories/branch.repository';
import { SUPABASE_CLIENT } from '../di/supabase-token';
import { SupabaseService } from './supabase.service';
import { LoggerService } from './logger.service';
import { BranchContextService } from './branch-context.service';
import { PublicBranchIdentityResolver } from '../application/identity/public-branch-identity.resolver';

/**
 * The admin dashboard and the repairs listing must resolve the same data scope.
 * `resolveAdminScopeBranchId` is that single source of truth:
 *   1. an explicitly selected branch always wins;
 *   2. super_admin / tenant_owner without a selection = global scope (null);
 *   3. every other role is locked to its profile branch.
 */
describe('BranchService.resolveAdminScopeBranchId', () => {
  const CENTRAL = 'de967f68-0000-4000-8000-000000000001';
  const OTHER = '15976671-0000-4000-8000-000000000002';

  let service: BranchService;
  let isSuperAdmin: jest.Mock;
  let getCurrentProfile: jest.Mock;
  let authState$: BehaviorSubject<{ isInitialized: boolean; user: unknown }>;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    isSuperAdmin = jest.fn().mockReturnValue(false);
    getCurrentProfile = jest.fn().mockReturnValue({ role: 'admin', branch_id: CENTRAL });
    authState$ = new BehaviorSubject<{ isInitialized: boolean; user: unknown }>({
      isInitialized: true,
      user: { id: 'user-1' },
    });

    TestBed.configureTestingModule({
      providers: [
        BranchService,
        { provide: AuthService, useValue: { isSuperAdmin, getCurrentProfile, authState$ } },
        { provide: TenantService, useValue: { getTenantId: () => 'tenant-1' } },
        { provide: BranchRepository, useValue: { getWhere: jest.fn().mockResolvedValue([]) } },
        { provide: SUPABASE_CLIENT, useValue: { from: jest.fn() } },
        {
          provide: SupabaseService,
          useValue: { getClient: jest.fn(), clearCacheForTable: jest.fn(), clearCache: jest.fn() },
        },
        { provide: LoggerService, useValue: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } },
        {
          provide: BranchContextService,
          useValue: { currentBranchId: () => null, setBranchId: jest.fn(), setCurrentBranchId: jest.fn() },
        },
        { provide: PublicBranchIdentityResolver, useValue: { resolve: jest.fn().mockResolvedValue(null) } },
      ],
    });

    service = TestBed.inject(BranchService);
  });

  it('returns null (global) for super_admin without an explicit selection', () => {
    isSuperAdmin.mockReturnValue(true);
    getCurrentProfile.mockReturnValue({ role: 'super_admin', branch_id: CENTRAL });

    expect(service.resolveAdminScopeBranchId()).toBeNull();
  });

  it('returns null (global) for tenant_owner without an explicit selection', () => {
    getCurrentProfile.mockReturnValue({ role: 'tenant_owner', branch_id: CENTRAL });

    expect(service.resolveAdminScopeBranchId()).toBeNull();
  });

  it('restricts staff roles to their profile branch', () => {
    getCurrentProfile.mockReturnValue({ role: 'branch_admin', branch_id: OTHER });

    expect(service.resolveAdminScopeBranchId()).toBe(OTHER);
  });

  it('returns null when staff has no assigned branch', () => {
    getCurrentProfile.mockReturnValue({ role: 'employee', branch_id: null });

    expect(service.resolveAdminScopeBranchId()).toBeNull();
  });

  it('an explicitly selected branch always wins, even for super_admin', () => {
    isSuperAdmin.mockReturnValue(true);
    getCurrentProfile.mockReturnValue({ role: 'super_admin', branch_id: CENTRAL });
    service.setCurrentBranch({ id: OTHER, name: 'Maxilubreze' } as never);

    expect(service.resolveAdminScopeBranchId()).toBe(OTHER);
  });

  it('uses the profile passed as argument instead of the global one', () => {
    expect(service.resolveAdminScopeBranchId({ role: 'branch_admin', branch_id: OTHER })).toBe(OTHER);
    expect(getCurrentProfile).not.toHaveBeenCalled();
  });

  it('drops the selected branch when the session ends (shared phone)', () => {
    getCurrentProfile.mockReturnValue({ role: 'branch_admin', branch_id: CENTRAL });

    service.setCurrentBranch({ id: OTHER, name: 'Maxilubreze' } as never);
    expect(service.resolveAdminScopeBranchId()).toBe(OTHER);
    expect(localStorage.getItem('arecofix_current_branch_id')).toBe(OTHER);

    authState$.next({ isInitialized: true, user: null });

    expect(service.resolveAdminScopeBranchId()).toBe(CENTRAL);
    expect(localStorage.getItem('arecofix_current_branch_id')).toBeNull();
  });

  it('keeps the selection while the session is alive', () => {
    service.setCurrentBranch({ id: OTHER, name: 'Maxilubreze' } as never);

    authState$.next({ isInitialized: true, user: { id: 'user-2' } });

    expect(service.resolveAdminScopeBranchId()).toBe(OTHER);
  });
});
