import { TestBed } from '@angular/core/testing';
import { SupabaseClient } from '@supabase/supabase-js';
import { BaseRepository } from './base.repository';
import { BranchContextService } from '../services/branch-context.service';
import { LoggerService } from '../services/logger.service';
import { SupabaseErrorHandlerService } from '../services/supabase-error-handler.service';
import { TenantService } from '../services/tenant.service';
import { TENANT_CONSTANTS } from '../constants/tenant.constants';

type TestProduct = { id?: string; tenant_id?: string; branch_id?: string | null };

class TestBranchRepository extends BaseRepository<TestProduct> {
  protected override tableName = 'products';
  protected override useBranchIsolation = true;

  constructor() {
    super({} as SupabaseClient, {} as LoggerService);
  }

  sanitize(payload: Partial<TestProduct>): Partial<TestProduct> {
    return this.sanitizePayload(payload);
  }
}

describe('BaseRepository branch payload sanitization', () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';

  function configure(branchId: string | null): TestBranchRepository {
    TestBed.configureTestingModule({
      providers: [
        TestBranchRepository,
        { provide: TenantService, useValue: { getTenantId: () => tenantId } },
        { provide: SupabaseErrorHandlerService, useValue: { handleError: jest.fn() } },
        { provide: BranchContextService, useValue: { getBranchId: () => branchId } },
      ],
    });
    return TestBed.inject(TestBranchRepository);
  }

  afterEach(() => TestBed.resetTestingModule());

  it('preserves an explicit null branch instead of replacing it with context', () => {
    const repo = configure('de967f68-7b15-44c0-bc98-952ccf06e1e5');

    expect(repo.sanitize({ branch_id: null }).branch_id).toBeNull();
  });

  it('does not inject the zero UUID sentinel as a branch', () => {
    const repo = configure(TENANT_CONSTANTS.FALLBACK_ID);

    expect(repo.sanitize({}).branch_id).toBeUndefined();
  });

  it('uses a valid branch context when a create payload omits branch_id', () => {
    const branchId = 'de967f68-7b15-44c0-bc98-952ccf06e1e5';
    const repo = configure(branchId);

    expect(repo.sanitize({}).branch_id).toBe(branchId);
  });
});
