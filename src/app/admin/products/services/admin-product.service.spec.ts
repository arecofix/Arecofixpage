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

describe('AdminProductService branch-safe updates', () => {
  const tenantId = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
  const branchId = 'de967f68-7b15-44c0-bc98-952ccf06e1e5';
  let service: AdminProductService;
  let productRepository: {
    getById: jest.Mock;
    update: jest.Mock;
  };
  let branchRepository: { getById: jest.Mock };
  let stockManagement: { updateStock: jest.Mock };

  function product(branch: string | null): Product {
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
    };
  }

  beforeEach(() => {
    productRepository = {
      getById: jest.fn().mockReturnValue(of(product(null))),
      update: jest.fn().mockReturnValue(of(product(null))),
    };
    branchRepository = { getById: jest.fn().mockReturnValue(of(null)) };
    stockManagement = { updateStock: jest.fn().mockResolvedValue(undefined) };

    TestBed.configureTestingModule({
      providers: [
        AdminProductService,
        { provide: ProductRepository, useValue: productRepository },
        { provide: BrandRepository, useValue: {} },
        { provide: CategoryRepository, useValue: {} },
        { provide: BranchRepository, useValue: branchRepository },
        { provide: CsvService, useValue: {} },
        { provide: AuthService, useValue: { getCurrentUser: () => null } },
        { provide: TenantService, useValue: { getTenantId: () => tenantId } },
        { provide: NotificationService, useValue: {} },
        { provide: BranchContextService, useValue: { getBranchId: () => '00000000-0000-0000-0000-000000000000' } },
        { provide: NotificationBaseRepository, useValue: {} },
        { provide: UserProfileRepository, useValue: {} },
        { provide: ProductsStore, useValue: { clearCache: jest.fn() } },
        { provide: StockManagementService, useValue: stockManagement },
        { provide: StockService, useValue: { recordMovement: jest.fn().mockResolvedValue(undefined) } },
        { provide: SUPABASE_CLIENT, useValue: { from: jest.fn() } },
      ],
    });
    service = TestBed.inject(AdminProductService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('keeps an explicitly null branch and never uses the zero UUID context', async () => {
    await service.updateProduct('product-1', { name: 'Updated', branch_id: null });

    expect(productRepository.update).toHaveBeenCalledWith('product-1', expect.objectContaining({ branch_id: null }));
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
});
