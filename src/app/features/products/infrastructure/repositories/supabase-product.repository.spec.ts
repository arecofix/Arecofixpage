import { TestBed } from '@angular/core/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SupabaseProductRepository } from './supabase-product.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { LoggerService } from '@app/core/services/logger.service';
import { TenantService } from '@app/core/services/tenant.service';
import { SupabaseErrorHandlerService } from '@app/core/services/supabase-error-handler.service';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { SupabaseStorageService } from '@app/core/services/supabase-storage.service';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';

describe('SupabaseProductRepository', () => {
  let repository: SupabaseProductRepository;
  let mockSupabase: {
    from: jest.Mock;
    rpc: jest.Mock;
  };
  let mockQueryBuilder: {
    select: jest.Mock;
    eq: jest.Mock;
    is: jest.Mock;
    in: jest.Mock;
    order: jest.Mock;
    range: jest.Mock;
    or: jest.Mock;
    maybeSingle: jest.Mock;
    then: jest.Mock;
  };
  let errorHandler: { handleError: jest.Mock };
  let branchContextBranchId: string | null;

  beforeEach(() => {
    branchContextBranchId = null;
    mockQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      then: jest.fn((resolve) => resolve({ data: [], count: 0, error: null })),
    };

    mockSupabase = {
      from: jest.fn().mockReturnValue(mockQueryBuilder),
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
    };

    errorHandler = { handleError: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        {
          provide: LoggerService,
          useValue: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
        },
        {
          provide: TenantService,
          useValue: { getTenantId: () => '00000000-0000-0000-0000-000000000000' },
        },
        { provide: SupabaseErrorHandlerService, useValue: errorHandler },
        { provide: StockManagementService, useValue: { updateStock: jest.fn() } },
        { provide: BranchContextService, useValue: { getBranchId: () => branchContextBranchId } },
        { provide: SupabaseStorageService, useValue: { uploadFile: jest.fn() } },
      ],
    });

    const injector = TestBed.inject(EnvironmentInjector);
    runInInjectionContext(injector, () => {
      repository = TestBed.inject(SupabaseProductRepository);
    });
  });

  it('getBySlug() should query products table with minimal=false selecting description and SEO metadata', (done) => {
    const fakeProductRow = {
      id: 'prod-123',
      name: 'Módulo Samsung A36 OLED',
      slug: 'modulo-samsung-a36-oled',
      description: 'Módulo original pantalla completa',
      price: 45000,
      is_active: true,
      meta_title: 'Módulo Samsung A36 OLED - Calidad Original',
      meta_description: 'Comprá tu pantalla original con garantía en Arecofix.',
      og_image: 'https://db.arecofix.com.ar/storage/v1/object/public/public-assets/products/display.webp',
    };

    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [fakeProductRow], count: 1, error: null })
    );

    repository.getBySlug('modulo-samsung-a36-oled').subscribe((product) => {
      expect(mockSupabase.from).toHaveBeenCalledWith('products');

      // Verify select includes description and SEO metadata
      const selectArg = mockQueryBuilder.select.mock.calls[0][0];
      expect(selectArg).toContain('description');
      expect(selectArg).toContain('meta_title');
      expect(selectArg).toContain('meta_description');
      expect(selectArg).toContain('specifications');
      expect(selectArg).toContain('gallery_urls');

      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('slug', 'modulo-samsung-a36-oled');

      expect(product).toBeDefined();
      expect(product?.name).toBe('Módulo Samsung A36 OLED');
      expect(product?.description).toBe('Módulo original pantalla completa');
      expect(product?.meta_title).toBe('Módulo Samsung A36 OLED - Calidad Original');
      expect(product?.meta_description).toBe('Comprá tu pantalla original con garantía en Arecofix.');
      done();
    });
  });

  it('getBySlug() can use aggregate public stock without changing its single-product contract', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({
        data: [{ id: 'public-product', name: 'Test', slug: 'test', price: 100, stock: 0 }],
        count: 1,
        error: null,
      })
    );
    mockSupabase.rpc.mockResolvedValue({
      data: [{ product_id: 'public-product', branch_id: null, total_quantity: 4, in_stock: true }],
      error: null,
    });

    repository.getBySlug('test', true).subscribe((product) => {
      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_public_stock_batch', {
        p_product_ids: ['public-product'],
        p_branch_id: null,
      });
      expect(product?.stock).toBe(4);
      expect(product?.branch_stock).toEqual([{ branch_id: null, quantity: 4 }]);
      done();
    });
  });

  describe('getById', () => {
    const baseRow = {
      id: 'product-1',
      name: 'Módulo con stock',
      slug: 'modulo-con-stock',
      description: 'Descripción',
      price: 1000,
      stock: 999,
      sale_price: 0,
      min_stock_alert: 0,
      is_active: true,
      is_featured: false,
      branch_id: 'branch-1' as string | null,
      branch_stock: [
        { branch_id: 'branch-1', quantity: 6, min_stock_alert: 0 },
        { branch_id: 'branch-2', quantity: 3, min_stock_alert: 2 },
      ],
      variants: [
        {
          id: 'variant-1',
          product_id: 'product-1',
          name: 'Rojo',
          stock: 2,
          price: 0,
          attributes: { color: 'rojo' },
          is_active: true,
        },
      ],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
    };

    it('selects branch stock and variants and maps stock from the product branch', async () => {
      mockQueryBuilder.maybeSingle.mockResolvedValue({ data: baseRow, error: null });

      const product = await firstValueFrom(repository.getById('product-1'));

      const selectArg = mockQueryBuilder.select.mock.calls[0][0] as string;
      expect(selectArg).toContain('product_stock_per_branch');
      expect(selectArg).toContain('product_variants');
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('id', 'product-1');
      expect(mockQueryBuilder.maybeSingle).toHaveBeenCalledTimes(1);

      expect(product).not.toBeNull();
      expect(product?.id).toBe('product-1');
      expect(product?.stock).toBe(6);
      expect(product?.sale_price).toBe(0);
      expect(product?.min_stock_alert).toBe(0);
      expect(product?.variants).toHaveLength(1);
      expect(product?.variants?.[0]).toMatchObject({
        id: 'variant-1',
        name: 'Rojo',
        price: 0,
        stock: 2,
      });
    });

    it('uses the central branch for global products without a stored or context branch', async () => {
      mockQueryBuilder.maybeSingle.mockResolvedValue({
        data: {
          ...baseRow,
          branch_id: null,
          branch_stock: [
            { branch_id: TENANT_CONSTANTS.CENTRAL_BRANCH_ID, quantity: 8, min_stock_alert: 2 },
          ],
        },
        error: null,
      });

      const product = await firstValueFrom(repository.getById('product-1'));

      expect(product?.stock).toBe(8);
    });

    it('prefers a valid branch context for global products without a stored branch', async () => {
      branchContextBranchId = 'branch-context';
      mockQueryBuilder.maybeSingle.mockResolvedValue({
        data: {
          ...baseRow,
          branch_id: null,
          branch_stock: [
            { branch_id: 'branch-context', quantity: 5, min_stock_alert: 2 },
            { branch_id: TENANT_CONSTANTS.CENTRAL_BRANCH_ID, quantity: 9, min_stock_alert: 2 },
          ],
        },
        error: null,
      });

      const product = await firstValueFrom(repository.getById('product-1'));

      expect(product?.stock).toBe(5);
    });

    it('ignores the zero UUID fallback in branch context', async () => {
      branchContextBranchId = TENANT_CONSTANTS.FALLBACK_ID;
      mockQueryBuilder.maybeSingle.mockResolvedValue({
        data: {
          ...baseRow,
          branch_id: null,
          branch_stock: [
            { branch_id: TENANT_CONSTANTS.CENTRAL_BRANCH_ID, quantity: 7, min_stock_alert: 2 },
          ],
        },
        error: null,
      });

      const product = await firstValueFrom(repository.getById('product-1'));

      expect(product?.stock).toBe(7);
    });

    it('returns null when the product does not exist', async () => {
      mockQueryBuilder.maybeSingle.mockResolvedValue({ data: null, error: null });

      const product = await firstValueFrom(repository.getById('missing'));

      expect(product).toBeNull();
    });

    it('delegates query errors to the error handler', async () => {
      const error = { message: 'boom', code: 'PGRST' };
      mockQueryBuilder.maybeSingle.mockResolvedValue({ data: null, error });

      const product = await firstValueFrom(repository.getById('product-1'));

      expect(product).toBeNull();
      expect(errorHandler.handleError).toHaveBeenCalledWith(error, 'getById products', true);
    });
  });

  it('findWithFilters() should automatically disable minimal mode when slug is queried', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ slug: 'bateria-iphone-14' }).subscribe(() => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0];
      expect(selectArg).toContain('description');
      expect(selectArg).toContain('specifications');
      done();
    });
  });

  it('findWithFilters() should automatically disable minimal mode when id is queried', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ id: 'uuid-456' }).subscribe(() => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0];
      expect(selectArg).toContain('description');
      done();
    });
  });

  it('findWithFilters() should exclude description when minimal=true for lightweight catalog grids', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ minimal: true }).subscribe(() => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0];
      expect(selectArg).not.toContain('description');
      expect(selectArg).toContain('price');
      expect(selectArg).toContain('name');
      done();
    });
  });

  it('findWithFilters() selects sale_price, min_stock_alert and variant metadata for the public store', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ minimal: false }).subscribe(() => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0] as string;
      expect(selectArg).toContain('sale_price');
      expect(selectArg).toContain('min_stock_alert');
      expect(selectArg).toContain('model_id');
      expect(selectArg).toContain('has_variants');
      expect(selectArg).toContain('variant_options');
      expect(selectArg).toContain('offer_start_date');
      expect(selectArg).toContain('offer_end_date');
      expect(selectArg).toContain('warranty_days');
      expect(selectArg).toContain('tax_percentage');
      expect(selectArg).toContain('weight');
      expect(selectArg).toContain('dimensions');
      expect(selectArg).toContain('seo_keywords');
      expect(selectArg).toContain('cross_sell_products');
      done();
    });
  });

  it('findWithFilters() keeps sale_price and min_stock_alert even in minimal mode', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ minimal: true }).subscribe(() => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0] as string;
      expect(selectArg).toContain('sale_price');
      expect(selectArg).toContain('min_stock_alert');
      expect(selectArg).not.toContain('model_id');
      expect(selectArg).not.toContain('has_variants');
      expect(selectArg).not.toContain('variant_options');
      done();
    });
  });

  it('uses the aggregate stock RPC for public listings and merges stock into the product shape', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({
        data: [{ id: 'public-product', name: 'Test', price: 100, stock: 0 }],
        count: 1,
        error: null,
      })
    );
    mockSupabase.rpc.mockResolvedValue({
      data: [{ product_id: 'public-product', branch_id: null, total_quantity: 5, in_stock: true }],
      error: null,
    });

    repository.findWithFilters({ public_stock: true }).subscribe((response) => {
      const selectArg = mockQueryBuilder.select.mock.calls[0][0];
      expect(selectArg).not.toContain('product_stock_per_branch');
      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_public_stock_batch', {
        p_product_ids: ['public-product'],
        p_branch_id: null,
      });
      expect(response.data[0].stock).toBe(5);
      expect(response.data[0].branch_stock).toEqual([{ branch_id: null, quantity: 5 }]);
      done();
    });
  });

  it('preserves the selected branch ID when public stock is requested for one branch', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({
        data: [{ id: 'public-product', name: 'Test', price: 100, stock: 0 }],
        count: 1,
        error: null,
      })
    );
    mockSupabase.rpc.mockResolvedValue({
      data: [{ product_id: 'public-product', branch_id: 'branch-1', total_quantity: 3, in_stock: true }],
      error: null,
    });

    repository.findWithFilters({ public_stock: true, branch_id: 'branch-1' }).subscribe((response) => {
      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_public_stock_batch', {
        p_product_ids: ['public-product'],
        p_branch_id: 'branch-1',
      });
      expect(response.data[0].stock).toBe(3);
      expect(response.data[0].branch_stock).toEqual([{ branch_id: 'branch-1', quantity: 3 }]);
      done();
    });
  });

  it('findWithFilters() should filter by branch isolation when branch_id is provided', (done) => {
    mockQueryBuilder.then = jest.fn((resolve) =>
      resolve({ data: [], count: 0, error: null })
    );

    repository.findWithFilters({ branch_id: 'branch-xyz' }).subscribe(() => {
      expect(mockQueryBuilder.or).toHaveBeenCalledWith(
        'is_global.eq.true,branch_id.eq.branch-xyz,branch_id.is.null'
      );
      done();
    });
  });
});
