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

describe('AdminProductImportService', () => {
  let service: AdminProductImportService;
  let csvService: CsvService;
  let mockProductRepo: any;
  let mockAdminProductService: any;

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
        { provide: BranchContextService, useValue: { getBranchId: () => null } },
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
      }),
    ]);
  });
});
