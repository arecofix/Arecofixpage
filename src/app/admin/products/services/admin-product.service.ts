import { Injectable, inject } from '@angular/core';
import { Product, ProductVariant } from '@app/features/products/domain/entities/product.entity';
import { Brand } from '@app/features/products/domain/entities/brand.entity';
import { Category } from '@app/features/products/domain/entities/category.entity';
import {
  ProductRepository,
  BulkPriceUpdate,
  ImportProductSummary
} from '@app/features/products/domain/repositories/product.repository';
import { BrandRepository } from '@app/features/products/domain/repositories/brand.repository';
import { CategoryRepository } from '@app/features/products/domain/repositories/category.repository';
import { BranchRepository } from '@app/core/repositories/branch.repository';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { CsvService } from '@app/shared/services/csv.service';
import { slugify as slugifyText } from '@app/shared/utils/slug.util';
import { firstValueFrom } from 'rxjs';
import { ROLES } from '@app/core/constants/roles.constants';
import { TenantService } from '@app/core/services/tenant.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { Branch } from '@app/shared/interfaces/branch.interface';
import { NotificationBaseRepository, NotificationPayload } from '../../../features/messages/domain/repositories/notification.repository';
import { UserProfileRepository } from '@app/core/repositories/user-profile.repository';
import { ProductsParams, ProductsResponse } from '@app/shared/interfaces/product.interface';
import { ProductsStore } from '@app/features/products/application/services/products.store';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { StockService } from '@app/features/products/application/services/stock.service';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';

const VARIANT_DB_COLUMNS = new Set<string>([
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
  'image_url'
]);

@Injectable({
  providedIn: 'root'
})
export class AdminProductService {
  private productRepo = inject(ProductRepository);
  private brandRepo = inject(BrandRepository);
  private categoryRepo = inject(CategoryRepository);
  private csvService = inject(CsvService);
  private auth = inject(AuthService);
  private tenantService = inject(TenantService);
  private notificationService = inject(NotificationService);
  private branchContextService = inject(BranchContextService);
  private branchRepo = inject(BranchRepository);
  private notificationRepo = inject(NotificationBaseRepository);
  private userProfileRepo = inject(UserProfileRepository);
  private productsStore = inject(ProductsStore);
  private stockService = inject(StockManagementService);
  private stockHistoryService = inject(StockService);
  private supabase = inject(SUPABASE_CLIENT);

  private toVariantDbRow(
    productId: string,
    tenantId: string,
    variant: Partial<ProductVariant>,
    updatedAt: string
  ): Record<string, unknown> {
    const rawStock = Number(variant.stock);
    const stock = Number.isFinite(rawStock) ? Math.max(0, Math.trunc(rawStock)) : 0;
    const rawAttributes = variant.attributes;
    const attributes = rawAttributes && typeof rawAttributes === 'object' && !Array.isArray(rawAttributes)
      ? rawAttributes
      : {};

    const row: Record<string, unknown> = {
      product_id: productId,
      tenant_id: tenantId,
      name: typeof variant.name === 'string' ? variant.name.trim() : '',
      stock,
      attributes,
      is_active: variant.is_active !== false,
      updated_at: updatedAt
    };

    if (typeof variant.id === 'string' && variant.id.length > 0 && !variant.id.startsWith('temp-')) {
      row['id'] = variant.id;
    }
    if (variant.sku !== undefined) {
      row['sku'] = variant.sku?.trim() || null;
    }
    if (variant.barcode !== undefined) {
      row['barcode'] = variant.barcode?.trim() || null;
    }
    if (variant.image_url !== undefined) {
      row['image_url'] = variant.image_url?.trim() || null;
    }
    if (variant.price !== undefined && variant.price !== null) {
      const price = Number(variant.price);
      if (Number.isFinite(price) && price >= 0) {
        row['price'] = price;
      }
    }

    const filtered: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      if (VARIANT_DB_COLUMNS.has(key)) {
        filtered[key] = row[key];
      }
    }
    return filtered;
  }

  async saveVariants(productId: string, variants: Partial<ProductVariant>[]): Promise<void> {
    const tenantId = this.tenantService.getTenantId();
    const updatedAt = new Date().toISOString();

    const { data: existingRows, error: fetchError } = await this.supabase
      .from('product_variants')
      .select('id')
      .eq('product_id', productId);

    if (fetchError) throw fetchError;

    const existingIds = new Set<string>(
      ((existingRows ?? []) as Array<{ id?: unknown }>)
        .map((row) => row.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    );

    const rows = (variants ?? []).map((variant) =>
      this.toVariantDbRow(productId, tenantId, variant, updatedAt)
    );

    const keptIds = new Set<string>();
    for (const row of rows) {
      if (typeof row['id'] === 'string' && existingIds.has(row['id'])) {
        keptIds.add(row['id']);
      }
    }

    const idsToDelete = [...existingIds].filter((id) => !keptIds.has(id));
    if (idsToDelete.length > 0) {
      const { error: deleteError } = await this.supabase
        .from('product_variants')
        .delete()
        .in('id', idsToDelete);
      if (deleteError) throw deleteError;
    }

    if (rows.length > 0) {
      const { error } = await this.supabase
        .from('product_variants')
        .upsert(rows, { onConflict: 'id' });
      if (error) throw error;
    }
  }

  async getProducts(): Promise<Product[]> {
    const user = this.auth.getCurrentUser();
    if (user) {
      const profile = await this.auth.getUserProfile(user.id);
      const contextBranchId = this.branchContextService.getBranchId();
      const isGlobalAdmin = this.auth.isSuperAdmin() || profile?.role === ROLES.TENANT_OWNER;
      const isCentralBranch = contextBranchId === TENANT_CONSTANTS.CENTRAL_BRANCH_ID || !contextBranchId;

      // Si es súper administrador o el dueño central
      if (isGlobalAdmin) {
        // Si hay una sucursal seleccionada en el contexto y no es central, filtramos por ella
        if (contextBranchId && !isCentralBranch) {
          return firstValueFrom(this.productRepo.getAll(contextBranchId));
        }
        // Si no, vemos todo
        return firstValueFrom(this.productRepo.getAll());
      }
      // Para empleados, siempre su sucursal
      return firstValueFrom(this.productRepo.getAll(profile?.branch_id));
    }
    return firstValueFrom(this.productRepo.getAll());
  }

  // --- MERCADO LIBRE ---
  async syncWithMercadoLibre(id: string): Promise<{ success: boolean; ml_item_id: string }> {
    return firstValueFrom(this.productRepo.syncWithMercadoLibre(id));
  }

  async getProductsPaginated(params: ProductsParams): Promise<ProductsResponse> {
    const contextBranchId = this.branchContextService.getBranchId();
    const profile = this.auth.getCurrentProfile();
    const role = profile?.role;
    const isGlobalAdmin =
      this.auth.isSuperAdmin() ||
      role === 'tenant_owner';
    const isCentralBranch = contextBranchId === TENANT_CONSTANTS.CENTRAL_BRANCH_ID || !contextBranchId;

    const targetBranchId = params.branch_id || contextBranchId;
    const enrichedParams: ProductsParams = {
      ...params,
      include_inactive: params.include_inactive ?? true,
      branch_id: (isGlobalAdmin && isCentralBranch && !params.branch_id) ? undefined : targetBranchId
    };
    return firstValueFrom(this.productsStore.getProductsPage(enrichedParams));
  }

  async getProduct(id: string): Promise<Product | null> {
    return firstValueFrom(this.productsStore.getProductDetail(id));
  }

  async getBrands(): Promise<Brand[]> {
    return firstValueFrom(this.brandRepo.getAll());
  }

  async getCategories(): Promise<Category[]> {
    return firstValueFrom(this.categoryRepo.getAll());
  }

  async getBranches(): Promise<Branch[]> {
    if (this.auth.isSuperAdmin()) {
      // Bypass tenant filter for SuperAdmins so they can see all created branches
      const supabase = typeof this.auth.getSupabaseClient === 'function'
        ? this.auth.getSupabaseClient()
        : this.supabase;
      const { data, error } = await supabase
        .from('branches')
        .select('*')
        .eq('is_active', true)
        .order('name');

      if (!error && data) {
        return data as Branch[];
      }
    }
    return firstValueFrom(this.branchRepo.getActiveBranches());
  }

  async getPendingApprovals(): Promise<Product[]> {
    return firstValueFrom(this.productRepo.getPendingApprovals());
  }

  async approveProduct(id: string): Promise<void> {
    await firstValueFrom(this.productRepo.approveProduct(id));
    this.productsStore.clearCache();
  }

  async rejectProduct(id: string): Promise<void> {
    await firstValueFrom(this.productRepo.rejectProduct(id));
    this.productsStore.clearCache();
  }

  async getPendingApprovalsCount(): Promise<number> {
    return firstValueFrom(this.productRepo.getPendingApprovalsCount());
  }

  async createProduct(input: Partial<Product>): Promise<void> {
    const user = this.auth.getCurrentUser();
    const hasVariants = Object.prototype.hasOwnProperty.call(input, 'variants');
    const { variants: rawVariants, ...rest } = input;
    const variants = rawVariants ?? [];
    const payload: Partial<Product> = { ...rest };
    const initialStock = payload.stock;

    let branchId = this.normalizeBranchId(
      payload.branch_id !== undefined ? payload.branch_id : this.branchContextService.getBranchId()
    );

    if (user) {
      const profile = await this.auth.getUserProfile(user.id);
      if (profile && profile.role === ROLES.STAFF) {
        // Staff-created products require manual approval
        payload.is_active = false;
        payload.is_global = false;
        branchId = this.normalizeBranchId(profile.branch_id) || branchId;

        // Trigger approval request for admins
        const tenantId = profile.tenant_id || this.tenantService.getTenantId();
        const admins = await firstValueFrom(this.userProfileRepo.getAdminsByTenant(tenantId));

        if (admins && admins.length > 0) {
          const notifications: NotificationPayload[] = admins.map((admin) => ({
            tenant_id: tenantId,
            user_id: admin.id,
            title: 'Nuevo Producto (Requiere Revisión)',
            message: `El empleado ha solicitado dar de alta el producto: ${payload.name}. Revísalo y apruébalo desde el catálogo.`,
            type: 'warning',
            link: '/admin/products'
          }));
          await this.notificationRepo.createMany(notifications);
        }
      } else if (profile && (profile.role === ROLES.ADMIN || profile.role === ROLES.TENANT_OWNER)) {
        if (payload.is_global === undefined) payload.is_global = true;
      }
    }

    if (payload.is_global === true) {
      branchId = null;
    }

    await this.ensureBranchBelongsToCurrentTenant(branchId);
    payload.branch_id = branchId ?? null;
    const createdProduct = await firstValueFrom(this.productRepo.create(payload as Product));

    try {
      if (createdProduct && createdProduct.id && initialStock !== undefined) {
        const stockBranchId = this.resolveEffectiveBranchId(branchId);
        const initialQuantity = this.toNonNegativeInteger(initialStock);
        await this.stockService.updateStock(createdProduct.id, stockBranchId, initialQuantity);
        if (initialQuantity > 0) {
          await this.stockHistoryService.recordMovement(
            createdProduct.id,
            initialQuantity,
            0,
            initialQuantity,
            'initial_stock',
            undefined,
            stockBranchId
          );
        }
      }

      if (createdProduct && createdProduct.id && hasVariants) {
        await this.saveVariants(createdProduct.id, variants);
      }
    } catch (subError) {
      // Rollback compensatorio para evitar productos huérfanos con stock/variantes rotas
      if (createdProduct && createdProduct.id) {
        try {
          await firstValueFrom(this.productRepo.delete(createdProduct.id));
        } catch (rollbackErr) {
          console.error('[AdminProductService] Fallo al revertir producto huérfano:', rollbackErr);
        }
      }
      throw subError;
    }

    this.productsStore.clearCache();
  }

  async updateProduct(id: string, input: Partial<Product>): Promise<void> {
    const hasVariants = Object.prototype.hasOwnProperty.call(input, 'variants');
    const { variants: rawVariants, ...rest } = input;
    const variants = rawVariants ?? [];
    const payload: Partial<Product> = { ...rest };
    const initialStock = payload.stock;

    const currentProduct = await firstValueFrom(this.productRepo.getById(id));
    const branchId = this.normalizeBranchId(
      payload.branch_id !== undefined ? payload.branch_id : currentProduct?.branch_id
    );
    if (payload.branch_id !== undefined) {
      await this.ensureBranchBelongsToCurrentTenant(branchId);
      payload.branch_id = branchId ?? null;
    }
    if (payload.is_active === true) {
      payload.deleted_at = null;
    }

    const previousStock = Number(currentProduct?.stock) || 0;
    const nextStock = initialStock !== undefined ? this.toNonNegativeInteger(initialStock) : undefined;
    const delta = nextStock !== undefined ? nextStock - previousStock : 0;

    // 1. Single clean update with the full payload (name, price, stock, etc.)
    await firstValueFrom(this.productRepo.update(id, payload));

    const stockBranchId = payload.branch_id !== undefined
      ? branchId
      : currentProduct?.branch_id ?? null;
    const effectiveStockBranchId = this.resolveEffectiveBranchId(stockBranchId);

    if (nextStock !== undefined) {
      await this.stockService.updateStock(id, effectiveStockBranchId, nextStock);
    }

    // 2. Record stock movement in stock_history if stock changed
    if (nextStock !== undefined && delta !== 0) {
      try {
        await this.stockHistoryService.recordMovement(
          id,
          delta,
          previousStock,
          nextStock,
          'manual_adjustment',
          undefined,
          effectiveStockBranchId
        );
      } catch (err) {
        console.warn('[AdminProductService] Error registrando ajuste en stock_history:', err);
      }
    }

    if (hasVariants) {
      await this.saveVariants(id, variants);
    }

    this.productsStore.clearCache();
  }

  private normalizeBranchId(branchId: string | null | undefined): string | null | undefined {
    const normalizedId = branchId?.trim();
    return normalizedId ? normalizedId : branchId === undefined ? undefined : null;
  }

  private resolveEffectiveBranchId(branchId: string | null | undefined): string {
    const normalized = this.normalizeBranchId(branchId);
    if (normalized && normalized !== TENANT_CONSTANTS.FALLBACK_ID && normalized !== TENANT_CONSTANTS.DEFAULT_BRANCH_ID) {
      return normalized;
    }

    const contextBranchId = this.normalizeBranchId(this.branchContextService.getBranchId());
    if (
      contextBranchId &&
      contextBranchId !== TENANT_CONSTANTS.FALLBACK_ID &&
      contextBranchId !== TENANT_CONSTANTS.DEFAULT_BRANCH_ID
    ) {
      return contextBranchId;
    }

    return TENANT_CONSTANTS.CENTRAL_BRANCH_ID;
  }

  private toNonNegativeInteger(value: unknown): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return Math.max(0, Math.trunc(numeric));
  }

  private async ensureBranchBelongsToCurrentTenant(branchId: string | null | undefined): Promise<void> {
    if (!branchId) return;

    const branch = await firstValueFrom(this.branchRepo.getById(branchId));
    if (!branch || branch.tenant_id !== this.tenantService.getTenantId()) {
      throw new Error('La sucursal seleccionada no existe o no pertenece a la empresa actual.');
    }
  }

  async softDeleteProduct(id: string): Promise<void> {
    await firstValueFrom(this.productRepo.softDelete(id));
    this.productsStore.clearCache();
  }

  getStockHistory(productId: string) {
    return this.stockHistoryService.getStockHistory(productId);
  }

  async getAvailableStock(productId: string) {
    return this.stockHistoryService.getAvailableStock(productId);
  }

  async getProductsByIds(ids: string[]): Promise<Product[]> {
    if (!ids.length) return [];
    const res = await firstValueFrom(this.productRepo.findWithFilters({ ids }));
    return res.data as unknown as Product[];
  }

  async uploadImage(file: File): Promise<string> {
    return this.productRepo.uploadImage(file);
  }

  slugify(text: string): string {
    return slugifyText(text);
  }

  async bulkCustomUpdate(updates: Array<{ id: string; payload: Record<string, unknown> }>): Promise<void> {
    const products = updates.map((update) => ({
      id: update.id,
      ...update.payload
    }) as unknown as Partial<Product>);
    await firstValueFrom(this.productRepo.updateMany(products));

    // Ensure stock is updated correctly in the dedicated table per branch
    const stockBranchId = this.resolveEffectiveBranchId(this.branchContextService.getBranchId());
    for (const update of updates) {
      const stockValue = update.payload['stock'];
      if (stockValue !== undefined) {
        await this.stockService.updateStock(update.id, stockBranchId, this.toNonNegativeInteger(stockValue));
      }
    }

    this.productsStore.clearCache();
  }

  async bulkDelete(ids: string[]): Promise<void> {
    await firstValueFrom(this.productRepo.bulkDelete(ids));
    this.productsStore.clearCache();
  }

  async bulkUpdateCategory(ids: string[], categoryId: string): Promise<void> {
    await firstValueFrom(this.productRepo.bulkUpdateCategory(ids, categoryId));
    this.productsStore.clearCache();
  }

  async getInventorySummary(branchId?: string) {
    return firstValueFrom(
      this.productRepo.getInventorySummary(
        branchId || this.branchContextService.getBranchId() || undefined
      )
    );
  }

  async bulkIncreasePrice(ids: string[], percentage: number): Promise<void> {
    const response = await firstValueFrom(this.productRepo.findWithFilters({ ids: ids }));
    const products = response.data;
    if (!products || products.length === 0) return;
    const updates = products.map((p) => ({ id: p.id, price: Math.round(p.price * (1 + percentage / 100)) }));
    await firstValueFrom(this.productRepo.updateMany(updates));
    this.productsStore.clearCache();
  }
}
