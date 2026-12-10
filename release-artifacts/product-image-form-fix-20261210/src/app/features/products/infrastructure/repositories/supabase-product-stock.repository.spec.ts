import { TestBed } from '@angular/core/testing';
import { SupabaseProductStockRepository } from './supabase-product-stock.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { DatabaseError } from '@app/core/errors/application.error';

const BRANCH_ID = 'branch-123';
const PRODUCT_ID_1 = 'prod-aaa';
const PRODUCT_ID_2 = 'prod-bbb';

function makeSupabaseMock(resolveValue: { data: unknown; error: unknown }) {
  const queryMock = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockResolvedValue(resolveValue),
  };
  return {
    from: jest.fn().mockReturnValue(queryMock),
    _queryMock: queryMock,
  };
}

function setup(resolveValue: { data: unknown; error: unknown }) {
  const supabaseMock = makeSupabaseMock(resolveValue);

  TestBed.configureTestingModule({
    providers: [
      SupabaseProductStockRepository,
      { provide: SUPABASE_CLIENT, useValue: supabaseMock },
    ],
  });

  return {
    repo: TestBed.inject(SupabaseProductStockRepository),
    supabaseMock,
  };
}

describe('SupabaseProductStockRepository.getStockByBranch', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('maps rows to Map<productId, quantity>', async () => {
    const rows = [
      { product_id: PRODUCT_ID_1, quantity: 10 },
      { product_id: PRODUCT_ID_2, quantity: 3 },
    ];
    const { repo } = setup({ data: rows, error: null });

    const result = await repo.getStockByBranch(BRANCH_ID, [PRODUCT_ID_1, PRODUCT_ID_2]);

    expect(result.size).toBe(2);
    expect(result.get(PRODUCT_ID_1)).toBe(10);
    expect(result.get(PRODUCT_ID_2)).toBe(3);
  });

  it('throws DatabaseError when Supabase returns error', async () => {
    const { repo } = setup({ data: null, error: { message: 'DB connection lost', code: '08006' } });

    await expect(
      repo.getStockByBranch(BRANCH_ID, [PRODUCT_ID_1])
    ).rejects.toBeInstanceOf(DatabaseError);
  });

  it('returns empty Map when productIds array is empty (short-circuit)', async () => {
    // Supabase must NOT be called at all
    const supabaseMock = makeSupabaseMock({ data: [], error: null });
    TestBed.configureTestingModule({
      providers: [
        SupabaseProductStockRepository,
        { provide: SUPABASE_CLIENT, useValue: supabaseMock },
      ],
    });
    const repo = TestBed.inject(SupabaseProductStockRepository);

    const result = await repo.getStockByBranch(BRANCH_ID, []);

    expect(result.size).toBe(0);
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });
});
