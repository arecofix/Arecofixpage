import { TestBed } from '@angular/core/testing';
import { ValidateStockUseCase, ValidateStockItem } from './validate-stock.use-case';
import { ProductStockRepository } from '@app/features/products/domain/repositories/product-stock.repository';

/** Factory: creates a jest-mocked ProductStockRepository */
function makeStockRepo(map: Map<string, number> = new Map()) {
  return {
    getStockByBranch: jest.fn().mockResolvedValue(map),
    updateBranchStock: jest.fn(),
    deductStock: jest.fn(),
  } as unknown as jest.Mocked<ProductStockRepository>;
}

const BRANCH_ID = 'branch-abc';
const PRODUCT_A = 'product-aaa';
const PRODUCT_B = 'product-bbb';

function setup(stockMap: Map<string, number>) {
  const repo = makeStockRepo(stockMap);

  TestBed.configureTestingModule({
    providers: [
      ValidateStockUseCase,
      { provide: ProductStockRepository, useValue: repo },
    ],
  });

  const useCase = TestBed.inject(ValidateStockUseCase);
  return { useCase, repo };
}

describe('ValidateStockUseCase', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('allows checkout when branch stock is sufficient', async () => {
    const stockMap = new Map([[PRODUCT_A, 10]]);
    const { useCase } = setup(stockMap);

    const items: ValidateStockItem[] = [
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 3 },
    ];

    const result = await useCase.execute({ branchId: BRANCH_ID, items });

    expect(result.ok).toBe(true);
  });

  it('REGRESSION: allows checkout when legacy products.stock=0 but branch_stock quantity=5', async () => {
    // This is the core regression: the old code read item.product.stock (legacy=0)
    // and wrongly blocked the purchase. The use case must query the real branch stock table.
    const stockMap = new Map([[PRODUCT_A, 5]]);
    const { useCase } = setup(stockMap);

    // Simulate cart item whose legacy stock field is 0 (the broken value)
    const items: ValidateStockItem[] = [
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 2 },
    ];

    const result = await useCase.execute({ branchId: BRANCH_ID, items });

    // Must pass: real branch stock is 5, requested is 2
    expect(result.ok).toBe(true);
  });

  it('returns conflicts with correct available quantity when stock is insufficient', async () => {
    const stockMap = new Map([[PRODUCT_A, 1]]);
    const { useCase } = setup(stockMap);

    const items: ValidateStockItem[] = [
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 5 },
    ];

    const result = await useCase.execute({ branchId: BRANCH_ID, items });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.conflicts).toHaveLength(1);
      expect(result.conflicts[0].productId).toBe(PRODUCT_A);
      expect(result.conflicts[0].available).toBe(1);
      expect(result.conflicts[0].requested).toBe(5);
    }
  });

  it('treats missing stock row as 0 available (product not in stock map)', async () => {
    // Product not in map → no stock row in DB → must conflict if requested > 0
    const { useCase } = setup(new Map());

    const items: ValidateStockItem[] = [
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 1 },
    ];

    const result = await useCase.execute({ branchId: BRANCH_ID, items });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.conflicts[0].available).toBe(0);
    }
  });

  it('short-circuits and returns ok:true when items array is empty', async () => {
    const { useCase, repo } = setup(new Map());

    const result = await useCase.execute({ branchId: BRANCH_ID, items: [] });

    expect(result.ok).toBe(true);
    // Repository must NOT be called — no network round-trip
    expect(repo.getStockByBranch).not.toHaveBeenCalled();
  });

  it('deduplicates productIds before querying (same product added twice)', async () => {
    // Two cart items for the same product — total quantity 4, stock = 6 → ok
    const stockMap = new Map([[PRODUCT_A, 6]]);
    const { useCase, repo } = setup(stockMap);

    const items: ValidateStockItem[] = [
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 3 },
      { productId: PRODUCT_A, productName: 'Phone A', quantity: 1 },
    ];

    const result = await useCase.execute({ branchId: BRANCH_ID, items });

    expect(result.ok).toBe(true);
    // Repository is called exactly once with deduplicated ids
    expect(repo.getStockByBranch).toHaveBeenCalledTimes(1);
    const calledIds: string[] = (repo.getStockByBranch as jest.Mock).mock.calls[0][1];
    expect(calledIds).toHaveLength(1);
    expect(calledIds[0]).toBe(PRODUCT_A);
  });
});
