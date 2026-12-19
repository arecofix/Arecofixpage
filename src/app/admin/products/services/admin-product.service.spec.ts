import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminProductService } from './admin-product.service';
import { Product } from '@app/features/products/domain/entities/product.entity';
import { ProductRepository } from '@app/features/products/domain/repositories/product.repository';
import { BrandRepository } from '@app/features/products/domain/repositories/brand.repository';
import { CategoryRepository } from '@app/features/products/domain/repositories/category.repository';
import { BranchRepository } from '@app/core/repositories/branch.repository';
import { AuthService } from '@app/core/services/auth.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { CsvService } from '@app/shared/services/csv.service';
import { NotificationService } from '@app/core/services/notification.service';
import { TenantService } from '@app/core/services/tenant.service';
import { NotificationBaseRepository } from '@app/features/messages/domain/repositories/notification.repository';
import { UserProfileRepository } from '@app/core/repositories/user-profile.repository';
import { ProductsStore } from '@app/features/products/application/services/products.store';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { StockService } from '@app/features/products/application/services/stock.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';

describe('AdminProductService', () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  const branchId = 'branch-branch-branch-branch-branch-000001';
  const otherBranchId = 'branch-branch-branch-branch-branch-000002';

  let service: AdminProductService;
  let productRepository: {
    getById: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    softDelete: jest.Mock;
    getAll: jest.Mock;
    findWithFilters: jest.Mock;
  };
  let branchRepository: { getById: jest.Mock };
  let stockManagement: { updateStock: jest.Mock };
  let stockHistory: { recordMovement: jest.Mock };
  let productsStore: { clearCache: jest.Mock };
  let authMock: {
    getCurrentUser: jest.Mock;
    getUserProfile: jest.Mock;
    isSuperAdmin: jest.Mock;
    getSupabaseClient: jest.Mock;
  };
  let branchContext: { getBranchId: jest.Mock };

  let existingVariantRows: Array<{ id: string }>;
  let variantFetchError: unknown;
  let variantDeleteError: unknown;
  let variantUpsertError: unknown;
  let deleteVariantIds: string[][];
  let upsertCalls: Array<{ rows: Array<Record<string, unknown>>; options: Record<string, unknown> }>;

  function product(branch: string | null, overrides: Partial<Product> = {}): Product {
    return {
      id: 'product-1',
      tenant_id: tenantId,
      branch_id: branch,
      name: 'Test product',
      slug: 'test-product',
      price: 100,
      category_id: null,
      stock: 2,
      is_featured: false,
      is_active: true,
      created_at: '',
      updated_at: '',
      ...overrides,
    };
  }

  beforeEach(() => {
    existingVariantRows = [];
    variantFetchError = null;
    variantDeleteError = null;
    variantUpsertError = null;
    deleteVariantIds = [];
    upsertCalls = [];

    const supabaseBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn(async () => ({ data: existingVariantRows, error: variantFetchError })),
      delete: jest.fn().mockReturnThis(),
      in: jest.fn(async (_column: string, ids: string[]) => {
        deleteVariantIds.push(ids);
        return { error: variantDeleteError };
      }),
      upsert: jest.fn(
        async (rows: Array<Record<string, unknown>>, options: Record<string, unknown>) => {
          upsertCalls.push({ rows, options });
          return { error: variantUpsertError };
        }
      ),
    };
    const supabase = {
      from: jest.fn().mockReturnValue(supabaseBuilder),
    };

    productRepository = {
      getById: jest.fn().mockReturnValue(of(product(null))),
      create: jest.fn().mockReturnValue(of(product(null, { id: 'new-product-id' }))),
      update: jest.fn().mockReturnValue(of(product(null))),
      delete: jest.fn().mockReturnValue(of(true)),
      softDelete: jest.fn().mockReturnValue(of(true)),
      getAll: jest.fn().mockReturnValue(of([])),
      findWithFilters: jest.fn().mockReturnValue(of({ data: [], items: 0, pages: 1 })),
    };
    branchRepository = {
      getById: jest.fn().mockReturnValue(of({ id: branchId, tenant_id: tenantId })),
    };
    stockManagement = { updateStock: jest.fn().mockResolvedValue(undefined) };
    stockHistory = { recordMovement: jest.fn().mockResolvedValue(undefined) };
    productsStore = { clearCache: jest.fn() };
    authMock = {
      getCurrentUser: jest.fn().mockReturnValue(null),
      getUserProfile: jest.fn().mockResolvedValue(null),
      isSuperAdmin: jest.fn().mockReturnValue(false),
      getSupabaseClient: jest.fn().mockReturnValue(supabase),
    };
    branchContext = { getBranchId: jest.fn().mockReturnValue(TENANT_CONSTANTS.FALLBACK_ID) };

    TestBed.configureTestingModule({
      providers: [
        AdminProductService,
        { provide: ProductRepository, useValue: productRepository },
        { provide: BrandRepository, useValue: {} },
        { provide: CategoryRepository, useValue: {} },
        { provide: BranchRepository, useValue: branchRepository },
        { provide: CsvService, useValue: {} },
        { provide: AuthService, useValue: authMock },
        { provide: TenantService, useValue: { getTenantId: () => tenantId } },
        { provide: NotificationService, useValue: {} },
        { provide: BranchContextService, useValue: branchContext },
        { provide: NotificationBaseRepository, useValue: {} },
        { provide: UserProfileRepository, useValue: {} },
        { provide: ProductsStore, useValue: productsStore },
        { provide: StockManagementService, useValue: stockManagement },
        { provide: StockService, useValue: stockHistory },
        { provide: SUPABASE_CLIENT, useValue: supabase },
      ],
    });
    service = TestBed.inject(AdminProductService);
  });

  afterEach(() => TestBed.resetTestingModule());

  describe('updateProduct - branch-safe updates', () => {
    it('keeps an explicitly null branch and never uses the zero UUID context', async () => {
      await service.updateProduct('product-1', { name: 'Updated', branch_id: null });

      expect(productRepository.update).toHaveBeenCalledWith(
        'product-1',
        expect.objectContaining({ branch_id: null })
      );
      expect(branchRepository.getById).not.toHaveBeenCalled();
      expect(stockManagement.updateStock).not.toHaveBeenCalled();
    });

    it('preserves the stored branch for a partial stock update', async () => {
      productRepository.getById.mockReturnValue(of(product(branchId)));

      await service.updateProduct('product-1', { stock: 4 });

      expect(productRepository.update).toHaveBeenCalledWith('product-1', { stock: 4 });
      expect(stockManagement.updateStock).toHaveBeenCalledWith('product-1', branchId, 4);
    });

    it('rejects a branch that belongs to another tenant before updating', async () => {
      branchRepository.getById.mockReturnValue(of({ id: branchId, tenant_id: 'other-tenant' }));

      await expect(service.updateProduct('product-1', { branch_id: branchId })).rejects.toThrow(
        'La sucursal seleccionada no existe o no pertenece a la empresa actual.'
      );
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('rejects a branch that does not exist before updating', async () => {
      branchRepository.getById.mockReturnValue(of(null));

      await expect(service.updateProduct('product-1', { branch_id: branchId })).rejects.toThrow(
        'La sucursal seleccionada no existe o no pertenece a la empresa actual.'
      );
      expect(productRepository.update).not.toHaveBeenCalled();
    });

    it('validates the selected branch belongs to the tenant before updating', async () => {
      await service.updateProduct('product-1', { branch_id: branchId, name: 'Sucursal' });

      expect(branchRepository.getById).toHaveBeenCalledWith(branchId);
      expect(productRepository.update).toHaveBeenCalledWith(
        'product-1',
        expect.objectContaining({ branch_id: branchId, name: 'Sucursal' })
      );
    });

    it('writes global product stock to the effective branch (context or central)', async () => {
      productRepository.getById.mockReturnValue(of(product(null)));

      await service.updateProduct('product-1', { stock: 9 });

      expect(stockManagement.updateStock).toHaveBeenCalledWith(
        'product-1',
        TENANT_CONSTANTS.CENTRAL_BRANCH_ID,
        9
      );
      expect(stockHistory.recordMovement).toHaveBeenCalledWith(
        'product-1',
        7,
        2,
        9,
        'manual_adjustment',
        undefined,
        TENANT_CONSTANTS.CENTRAL_BRANCH_ID
      );
    });

    it('uses a valid context branch when the product is global and there is no stored branch', async () => {
      branchContext.getBranchId.mockReturnValue(otherBranchId);
      productRepository.getById.mockReturnValue(of(product(null)));

      await service.updateProduct('product-1', { stock: 5 });

      expect(stockManagement.updateStock).toHaveBeenCalledWith('product-1', otherBranchId, 5);
    });

    it('adds deleted_at null when reactivating a product', async () => {
      await service.updateProduct('product-1', { is_active: true });

      expect(productRepository.update).toHaveBeenCalledWith(
        'product-1',
        expect.objectContaining({ is_active: true, deleted_at: null })
      );
    });

    it('does not add deleted_at when deactivating a product', async () => {
      await service.updateProduct('product-1', { is_active: false });

      const payload = productRepository.update.mock.calls[0][1] as Record<string, unknown>;
      expect(payload['is_active']).toBe(false);
      expect('deleted_at' in payload).toBe(false);
    });

    it('supports stock 0 and records the negative movement', async () => {
      productRepository.getById.mockReturnValue(of(product(branchId, { stock: 5 })));

      await service.updateProduct('product-1', { stock: 0 });

      expect(stockManagement.updateStock).toHaveBeenCalledWith('product-1', branchId, 0);
      expect(stockHistory.recordMovement).toHaveBeenCalledWith(
        'product-1',
        -5,
        5,
        0,
        'manual_adjustment',
        undefined,
        branchId
      );
    });

    it('does not mutate the input payload and never forwards variants to the product update', async () => {
      const variants = [
        { id: 'temp-1', name: 'Rojo', stock: 1, attributes: {}, is_active: true },
      ];
      const input: Partial<Product> = {
        name: 'Updated',
        variants: variants as unknown as Product['variants'],
      };

      await service.updateProduct('product-1', input);

      expect(input.variants).toBe(variants);
      const payload = productRepository.update.mock.calls[0][1] as Record<string, unknown>;
      expect('variants' in payload).toBe(false);
      expect(payload['name']).toBe('Updated');
      expect(productsStore.clearCache).toHaveBeenCalled();
    });

    it('clears cache after a successful update', async () => {
      await service.updateProduct('product-1', { name: 'Updated' });
      expect(productsStore.clearCache).toHaveBeenCalledTimes(1);
    });
  });

  describe('saveVariants - synchronization', () => {
    it('updates existing variants, creates new ones and deletes removed ones', async () => {
      existingVariantRows = [{ id: 'var-existing' }, { id: 'var-removed' }];

      await service.updateProduct('product-1', {
        variants: [
          {
            id: 'var-existing',
            name: '  Rojo  ',
            sku: '  SKU-R  ',
            barcode: '  BC-R  ',
            price: 120,
            stock: 4,
            attributes: { color: 'rojo' },
            is_active: false,
          },
          {
            id: 'temp-1',
            name: 'Azul',
            stock: 2,
            attributes: { color: 'azul' },
            is_active: true,
          },
        ],
      });

      expect(deleteVariantIds).toEqual([['var-removed']]);
      expect(upsertCalls).toHaveLength(1);
      const rows = upsertCalls[0].rows;
      expect(upsertCalls[0].options).toEqual({ onConflict: 'id' });
      expect(rows).toHaveLength(2);

      expect(rows[0]).toMatchObject({
        id: 'var-existing',
        product_id: 'product-1',
        tenant_id: tenantId,
        name: 'Rojo',
        sku: 'SKU-R',
        barcode: 'BC-R',
        price: 120,
        stock: 4,
        attributes: { color: 'rojo' },
        is_active: false,
        updated_at: expect.any(String),
      });
      expect(rows[1]).toMatchObject({
        product_id: 'product-1',
        tenant_id: tenantId,
        name: 'Azul',
        stock: 2,
        attributes: { color: 'azul' },
        is_active: true,
        updated_at: expect.any(String),
      });
      expect(rows[1]['id']).toBeUndefined();
    });

    it('never sends non-database columns in variant rows', async () => {
      await service.updateProduct('product-1', {
        variants: [
          {
            id: 'temp-1',
            name: 'Rojo',
            stock: 1,
            attributes: {},
            is_active: true,
          },
        ],
      });

      const row = upsertCalls[0].rows[0];
      const allowed = [
        'id',
        'product_id',
        'tenant_id',
        'name',
        'sku',
        'price',
        'stock',
        'attributes',
        'is_active',
        'created_at',
        'updated_at',
        'barcode',
        'image_url',
      ];
      for (const key of Object.keys(row)) {
        expect(allowed).toContain(key);
      }
    });

    it('deletes all existing variants and skips upsert when the list is empty', async () => {
      existingVariantRows = [{ id: 'var-1' }, { id: 'var-2' }];

      await service.updateProduct('product-1', { variants: [] });

      expect(deleteVariantIds).toEqual([['var-1', 'var-2']]);
      expect(upsertCalls).toHaveLength(0);
    });

    it('does not touch variants when the update payload omits the variants key', async () => {
      await service.updateProduct('product-1', { name: 'Sin variantes' });

      expect(existingVariantRows).toEqual([]);
      expect(upsertCalls).toHaveLength(0);
    });

    it('does not delete any existing variant when all are kept', async () => {
      existingVariantRows = [{ id: 'var-1' }];

      await service.updateProduct('product-1', {
        variants: [
          {
            id: 'var-1',
            name: 'Editada',
            sku: '',
            barcode: '',
            stock: 3,
            attributes: {},
            is_active: true,
          },
        ],
      });

      expect(deleteVariantIds).toEqual([]);
      expect(upsertCalls).toHaveLength(1);
      expect(upsertCalls[0].rows[0]).toMatchObject({ sku: null, barcode: null });
    });

    it('propagates variant synchronization errors', async () => {
      variantUpsertError = { message: 'upsert failed' };

      await expect(
        service.updateProduct('product-1', {
          variants: [{ name: 'Rojo', stock: 1, attributes: {}, is_active: true }],
        })
      ).rejects.toEqual({ message: 'upsert failed' });
    });

    it('propagates variant delete errors', async () => {
      existingVariantRows = [{ id: 'var-1' }];
      variantDeleteError = { message: 'delete failed' };

      await expect(service.updateProduct('product-1', { variants: [] })).rejects.toEqual({
        message: 'delete failed',
      });
    });
  });

  describe('createProduct', () => {
    it('creates a product, writes initial stock to an effective branch and clears cache', async () => {
      await service.createProduct({
        name: 'Nuevo producto',
        price: 1000,
        stock: 10,
        branch_id: null,
        is_global: true,
      });

      expect(productRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Nuevo producto',
          price: 1000,
          stock: 10,
          branch_id: null,
          is_global: true,
        })
      );
      expect(stockManagement.updateStock).toHaveBeenCalledWith(
        'new-product-id',
        TENANT_CONSTANTS.CENTRAL_BRANCH_ID,
        10
      );
      expect(stockHistory.recordMovement).toHaveBeenCalledWith(
        'new-product-id',
        10,
        0,
        10,
        'initial_stock',
        undefined,
        TENANT_CONSTANTS.CENTRAL_BRANCH_ID
      );
      expect(productsStore.clearCache).toHaveBeenCalled();
    });

    it('writes initial stock to the selected branch when the product belongs to a branch', async () => {
      await service.createProduct({
        name: 'Producto sucursal',
        price: 100,
        stock: 3,
        branch_id: branchId,
        is_global: false,
      });

      expect(branchRepository.getById).toHaveBeenCalledWith(branchId);
      expect(stockManagement.updateStock).toHaveBeenCalledWith('new-product-id', branchId, 3);
    });

    it('does not record a stock movement when initial stock is 0', async () => {
      await service.createProduct({ name: 'Sin stock', price: 100, stock: 0, branch_id: branchId });

      expect(stockManagement.updateStock).toHaveBeenCalledWith('new-product-id', branchId, 0);
      expect(stockHistory.recordMovement).not.toHaveBeenCalled();
    });

    it('resolves the default branch from context when branch_id is omitted', async () => {
      branchContext.getBranchId.mockReturnValue(otherBranchId);

      await service.createProduct({ name: 'Contexto', price: 100, stock: 1 });

      expect(branchRepository.getById).toHaveBeenCalledWith(otherBranchId);
      expect(productRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ branch_id: otherBranchId })
      );
    });

    it('rejects a branch from another tenant before creating', async () => {
      branchRepository.getById.mockReturnValue(of({ id: branchId, tenant_id: 'other-tenant' }));

      await expect(
        service.createProduct({ name: 'Malo', price: 100, stock: 1, branch_id: branchId })
      ).rejects.toThrow('La sucursal seleccionada no existe o no pertenece a la empresa actual.');
      expect(productRepository.create).not.toHaveBeenCalled();
    });

    it('saves variants on creation without mutating the input payload', async () => {
      const variants = [
        {
          id: 'temp-1',
          name: 'Rojo',
          sku: 'R-1',
          stock: 2,
          attributes: { color: 'rojo' },
          is_active: true,
        },
      ];
      const input: Partial<Product> = {
        name: 'Con variantes',
        price: 100,
        stock: 5,
        branch_id: null,
        variants: variants as unknown as Product['variants'],
      };

      await service.createProduct(input);

      expect(input.variants).toBe(variants);
      expect(input.branch_id).toBeNull();
      const createPayload = productRepository.create.mock.calls[0][0] as Record<string, unknown>;
      expect('variants' in createPayload).toBe(false);
      expect(upsertCalls).toHaveLength(1);
      expect(upsertCalls[0].rows[0]).toMatchObject({
        product_id: 'new-product-id',
        name: 'Rojo',
        sku: 'R-1',
        stock: 2,
      });
    });

    it('rolls back the created product if variant saving fails', async () => {
      variantUpsertError = { message: 'variants failed' };
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(
        service.createProduct({
          name: 'Con error',
          price: 100,
          stock: 1,
          branch_id: null,
          variants: [{ name: 'Rojo', stock: 1, attributes: {}, is_active: true }],
        })
      ).rejects.toEqual({ message: 'variants failed' });

      expect(productRepository.delete).toHaveBeenCalledWith('new-product-id');
      expect(productsStore.clearCache).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('forces staff-created products inactive and scoped to the staff branch', async () => {
      const createMany = jest.fn().mockResolvedValue(undefined);
      const getAdminsByTenant = jest.fn().mockReturnValue(of([{ id: 'admin-1' }]));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          AdminProductService,
          { provide: ProductRepository, useValue: productRepository },
          { provide: BrandRepository, useValue: {} },
          { provide: CategoryRepository, useValue: {} },
          { provide: BranchRepository, useValue: branchRepository },
          { provide: CsvService, useValue: {} },
          {
            provide: AuthService,
            useValue: {
              getCurrentUser: () => ({ id: 'staff-user' }),
              getUserProfile: jest.fn().mockResolvedValue({
                id: 'staff-user',
                role: 'staff',
                tenant_id: tenantId,
                branch_id: branchId,
              }),
              isSuperAdmin: () => false,
              getSupabaseClient: () => undefined,
            },
          },
          { provide: TenantService, useValue: { getTenantId: () => tenantId } },
          { provide: NotificationService, useValue: {} },
          { provide: BranchContextService, useValue: branchContext },
          {
            provide: NotificationBaseRepository,
            useValue: { createMany },
          },
          {
            provide: UserProfileRepository,
            useValue: { getAdminsByTenant },
          },
          { provide: ProductsStore, useValue: productsStore },
          { provide: StockManagementService, useValue: stockManagement },
          { provide: StockService, useValue: stockHistory },
          { provide: SUPABASE_CLIENT, useValue: { from: jest.fn() } },
        ],
      });
      const staffService = TestBed.inject(AdminProductService);

      await staffService.createProduct({
        name: 'Solicitud staff',
        price: 100,
        stock: 1,
        is_global: true,
        branch_id: null,
      });

      expect(productRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Solicitud staff',
          is_active: false,
          is_global: false,
          branch_id: branchId,
        })
      );
      expect(createMany).toHaveBeenCalledWith([
        expect.objectContaining({
          tenant_id: tenantId,
          user_id: 'admin-1',
          type: 'warning',
          link: '/admin/products',
        }),
      ]);
    });
  });

  describe('softDeleteProduct and cache invalidation', () => {
    it('soft deletes a product and clears the cache', async () => {
      await service.softDeleteProduct('product-1');

      expect(productRepository.softDelete).toHaveBeenCalledWith('product-1');
      expect(productsStore.clearCache).toHaveBeenCalled();
    });
  });
});
