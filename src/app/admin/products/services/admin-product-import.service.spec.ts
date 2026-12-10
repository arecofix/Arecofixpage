import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminProductImportService } from './admin-product-import.service';
import { CsvService } from '@app/shared/services/csv.service';
import { StructuredLoggerService } from '@app/core/infrastructure/logging/structured-logger.service';
import { AdminProductService } from './admin-product.service';
import { ProductRepository } from '@app/features/products/domain/repositories/product.repository';
import { BrandRepository } from '@app/features/products/domain/repositories/brand.repository';
import { CategoryRepository } from '@app/features/products/domain/repositories/category.repository';
import { ProductsStore } from '@app/features/products/application/services/products.store';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { BranchRepository } from '@app/core/repositories/branch.repository';
import { TenantService } from '@app/core/services/tenant.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';

describe('AdminProductImportService', () => {
  let service: AdminProductImportService;
  let csvService: CsvService;
  let mockProductRepo: any;
  let mockAdminProductService: any;
  let mockBranchRepo: { getById: jest.Mock };
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  let currentBranchId: string | null;

  beforeEach(() => {
    mockProductRepo = {
      getAllForImport: jest.fn().mockReturnValue(
        of([
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Modulo Samsung A10',
            slug: 'modulo-samsung-a10',
            sku: 'MOD-A10',
            price: 10000,
            gallery_urls: ['products/a10.webp', 'products/a10-detail.webp'],
          },
        ]),
      ),
      bulkUpdatePrices: jest.fn().mockReturnValue(of({ updated: 1, errors: 0 })),
      upsertMany: jest.fn().mockReturnValue(of([])),
    };

    mockAdminProductService = {
      getProducts: jest.fn().mockResolvedValue([
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Modulo Samsung A10',
          slug: 'modulo-samsung-a10',
          description: 'Pantalla original',
          price: 15000,
          currency: 'ARS',
          stock: 4,
          is_active: true,
          is_featured: false,
          brand_id: 'b-1',
          category_id: 'c-1',
          image_url: 'products/a10.webp',
          sku: 'MOD-A10',
        },
      ]),
      getBrands: jest.fn().mockResolvedValue([{ id: 'b-1', name: 'Samsung' }]),
      getCategories: jest.fn().mockResolvedValue([{ id: 'c-1', name: 'Módulos' }]),
    };
    mockAdminProductService.getBrands.mockResolvedValue([{ id: 'b-1', name: 'Samsung', tenant_id: tenantId }]);
    mockAdminProductService.getCategories.mockResolvedValue([{ id: 'c-1', name: 'Módulos', tenant_id: tenantId }]);
    mockBranchRepo = { getById: jest.fn().mockReturnValue(of(null)) };
    currentBranchId = null;

    TestBed.configureTestingModule({
      providers: [
        AdminProductImportService,
        CsvService,
        {
          provide: StructuredLoggerService,
          useValue: {
            startTimer: () => jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
          },
        },
        { provide: AdminProductService, useValue: mockAdminProductService },
        { provide: ProductRepository, useValue: mockProductRepo },
        { provide: BrandRepository, useValue: { create: jest.fn() } },
        { provide: CategoryRepository, useValue: { create: jest.fn() } },
        { provide: ProductsStore, useValue: { clearCache: jest.fn() } },
        { provide: StockManagementService, useValue: { updateStock: jest.fn() } },
        { provide: BranchContextService, useValue: { getBranchId: () => currentBranchId } },
        { provide: BranchRepository, useValue: mockBranchRepo },
        { provide: TenantService, useValue: { getTenantId: () => tenantId } },
        { provide: SUPABASE_CLIENT, useValue: { from: jest.fn() } },
      ],
    });

    service = TestBed.inject(AdminProductImportService);
    csvService = TestBed.inject(CsvService);
  });

  it('should export unified Meta + price list CSV with readable brand and category names', async () => {
    const exportSpy = jest.spyOn(csvService, 'exportToCsv').mockImplementation(() => undefined);

    await service.exportUnifiedCatalogCSV();

    expect(exportSpy).toHaveBeenCalledTimes(1);
    const [rows, filename, headers] = exportSpy.mock.calls[0];
    expect(filename).toContain('catalogo_arecofix_');
    expect(headers).toContain('title');
    expect(headers).toContain('image_link');
    expect(headers).toContain('brand');
    expect(headers).toContain('category');
    expect(rows[0]).toMatchObject({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Modulo Samsung A10',
      price: '15000.00 ARS',
      brand: 'Samsung',
      category: 'Módulos',
      quantity_to_sell_on_facebook: 4,
      availability: 'in stock',
    });
  });

  it('should import unified/Meta CSV format and update existing product metadata and price', async () => {
    const csvContent =
      '\uFEFF"id","title","description","price","brand","category","quantity_to_sell_on_facebook","image_link"\n' +
      '"11111111-1111-4111-8111-111111111111","Modulo Samsung A10","Display OLED nuevo","18500.00 ARS","Samsung","Módulos","12","https://cdn.example.com/a10.webp"';

    const file = new File([csvContent], 'catalogo.csv', { type: 'text/csv' });
    const report = await service.importProductsFromCSV(file);

    expect(report.skipped).toBe(0);
    expect(report.priceUpdated).toBe(1);
    expect(mockProductRepo.bulkUpdatePrices).toHaveBeenCalledWith([
      expect.objectContaining({
        id: '11111111-1111-4111-8111-111111111111',
        price: 18500,
        description: 'Display OLED nuevo',
        stock: 12,
        brand_id: 'b-1',
        category_id: 'c-1',
        image_url: 'https://cdn.example.com/a10.webp',
        gallery_urls: ['https://cdn.example.com/a10.webp', 'products/a10.webp', 'products/a10-detail.webp'],
      }),
    ]);
  });

  it('rejects new products when there is no selected branch', async () => {
    const csvContent = 'name,price\nNuevo producto,1200';
    const report = await service.importProductsFromCSV(new File([csvContent], 'catalogo.csv', { type: 'text/csv' }));

    expect(report.inserted).toBe(0);
    expect(report.details[0]).toContain('Seleccioná una sucursal');
    expect(mockProductRepo.upsertMany).not.toHaveBeenCalled();
  });

  it('rejects category UUIDs that are not in the current tenant', async () => {
    const csvContent = 'name,price,category_id\nNuevo producto,1200,22222222-2222-4222-8222-222222222222';
    const report = await service.importProductsFromCSV(new File([csvContent], 'catalogo.csv', { type: 'text/csv' }));

    expect(report.inserted).toBe(0);
    expect(report.details[0]).toContain('no pertenece al tenant actual');
    expect(mockProductRepo.upsertMany).not.toHaveBeenCalled();
  });

  it('inserts new products with the selected tenant and validated branch', async () => {
    currentBranchId = 'de967f68-7b15-44c0-bc98-952ccf06e1e5';
    mockBranchRepo.getById.mockReturnValue(of({ id: currentBranchId, tenant_id: tenantId }));
    const csvContent = 'name,price\nNuevo producto,1200';

    await service.importProductsFromCSV(new File([csvContent], 'catalogo.csv', { type: 'text/csv' }));

    expect(mockProductRepo.upsertMany).toHaveBeenCalledWith([
      expect.objectContaining({ tenant_id: tenantId, branch_id: currentBranchId, is_global: false }),
    ]);
  });
});
