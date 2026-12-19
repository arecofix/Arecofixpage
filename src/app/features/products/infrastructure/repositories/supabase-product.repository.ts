import { Injectable, inject } from '@angular/core';
import { Observable, from, of, firstValueFrom } from 'rxjs';
import { map, catchError, switchMap } from 'rxjs/operators';
import { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from '@app/core/services/auth.service';
import { LoggerService } from '@app/core/services/logger.service';
import { TenantService } from '@app/core/services/tenant.service';
import { ProductRepository, ImportProductSummary, BulkPriceUpdate } from '../../domain/repositories/product.repository';
import { Product } from '../../domain/entities/product.entity';
import { ProductsParams, ProductsResponse } from '@app/public/products/interfaces';
import { SearchUtils } from '@app/shared/utils/search.utils';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { ProductMapper } from '../mappers/product.mapper';
import { SupabaseErrorHandlerService } from '@app/core/services/supabase-error-handler.service';
import { BaseRepository } from '@app/core/repositories/base.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';
import { SupabaseStorageService } from '@app/core/services/supabase-storage.service';
import { BranchContextService } from '@app/core/services/branch-context.service';

@Injectable({
  providedIn: 'root'
})
export class SupabaseProductRepository extends BaseRepository<Product> implements ProductRepository {
  protected override tableName = 'products';

  override create(item: Partial<Product>): Observable<Product> {
    const dbPayload = ProductMapper.mapToDb(item);
    return super.create(dbPayload as Partial<Product>);
  }

  override update(id: string, item: Partial<Product>): Observable<Product> {
    const dbPayload = ProductMapper.mapUpdateToDb(item);
    return super.update(id, dbPayload as Partial<Product>);
  }

  softDelete(id: string): Observable<void> {
    const payload = {
      is_active: false,
      deleted_at: new Date().toISOString(),
    };
    return this.update(id, payload as Partial<Product>).pipe(map(() => void 0));
  }
  protected override isGlobalTable = false;
  protected override useSoftDeletes = true;
  protected override suppressAuthNotifications = true;
  protected override useStrictBranchIsolation = false;
  protected override useBranchIsolation = true;

  private stockService = inject(StockManagementService);

  constructor() {
    const supabase = inject(SUPABASE_CLIENT);
    const logger = inject(LoggerService);
    super(supabase, logger);
  }

  override getById(id: string, _options?: { select?: string }): Observable<Product | null> {
    const selectFields = `
      *,
      branch_stock:product_stock_per_branch(quantity, branch_id, min_stock_alert),
      variants:product_variants(*)`;

    const query = this.applyTenantFilter(
      this.supabase.from(this.tableName).select(selectFields).eq('id', id)
    );

    return from(query.maybeSingle()).pipe(
      map(({ data, error }) => {
        if (error) {
          this.errorHandler.handleError(error, 'getById products', this.suppressAuthNotifications);
        }
        if (!data) return null;

        const row = data as Record<string, unknown>;
        const rowBranchId = typeof row['branch_id'] === 'string' && row['branch_id'].trim().length > 0
          ? row['branch_id']
          : null;
        const contextBranchId = this.branchContextService?.getBranchId();
        const validContextBranchId = contextBranchId &&
          contextBranchId !== TENANT_CONSTANTS.FALLBACK_ID &&
          contextBranchId !== TENANT_CONSTANTS.DEFAULT_BRANCH_ID
          ? contextBranchId
          : null;
        const stockBranchId = rowBranchId ?? validContextBranchId ?? TENANT_CONSTANTS.CENTRAL_BRANCH_ID;

        return ProductMapper.mapFromDb(row, stockBranchId);
      })
    );
  }

  getBySlug(slug: string, publicStock = false): Observable<Product | null> {
    return this.findWithFilters({ slug, _page: 1, _per_page: 1, minimal: false, public_stock: publicStock }).pipe(
      map(res => (res.data && res.data.length > 0 ? (res.data[0] as unknown as Product) : null))
    );
  }

  findWithFilters(params: ProductsParams = {}): Observable<ProductsResponse> {
    const {
      _page = 1,
      _per_page = 10,
      category_id,
      brand_id,
      description,
      featured,
      id,
      name,
      price,
      slug,
      min_price,
      max_price
    } = params;

    // Automatic minimal inference: single item lookups by slug or id require full fields by default
    const isSingleLookup = Boolean(slug || id);
    const minimal = params.minimal !== undefined ? params.minimal : !isSingleLookup;
    
    const hasExplicitBranch = 'branch_id' in params;
    const branch_id = hasExplicitBranch ? params.branch_id : (this.branchContextService?.getBranchId() || undefined);

    const start = (_page - 1) * _per_page;
    const end = start + _per_page - 1;

    let selectFields = `
      id, name, slug, price, retail_price, sale_price, currency, cost_price, image_url, category_id, brand_id, 
      is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, min_stock_alert, branch_id`;

    if (!params.public_stock) {
      selectFields += `, branch_stock:product_stock_per_branch(quantity, branch_id, min_stock_alert)`;
    }
    selectFields += `, variants:product_variants(*)`;

    if (!minimal) {
      selectFields += ', description, media_metadata, gallery_urls, specifications, meta_title, meta_description, og_image, seo_keywords, warranty_days, tax_percentage, weight, dimensions, cross_sell_products, offer_start_date, offer_end_date, model_id, has_variants, variant_options';
    }

    // GET https://<TU_SUPABASE_URL>/rest/v1/products?select=...
    let baseQuery = this.supabase
      .from('products')
      .select(selectFields, { count: 'exact' });
      
    let query = this.applyTenantFilter(baseQuery);

    if (branch_id) {
      query = query.or(`is_global.eq.true,branch_id.eq.${branch_id},branch_id.is.null`);
    }

    if (params.is_active !== undefined) {
      query = query.eq('is_active', params.is_active);
    } else if (!params.include_inactive) {
      query = query.eq('is_active', true);
    }

    if (params.category_ids && params.category_ids.length > 0) {
      query = query.in('category_id', params.category_ids);
    } else if (category_id === 'none') {
      query = query.is('category_id', null);
    } else if (category_id) {
      query = query.eq('category_id', category_id);
    }
    
    if (brand_id === 'none') {
      query = query.is('brand_id', null);
    } else if (brand_id) {
      query = query.eq('brand_id', brand_id);
    }

    if (params.completeness_filter) {
      switch (params.completeness_filter) {
        case 'missing_image':
          query = query.or('image_url.is.null,image_url.eq.""');
          break;
        case 'missing_desc':
          query = query.or('description.is.null,description.eq.""');
          break;
        case 'missing_seo':
          query = query.or('meta_title.is.null,meta_title.eq."",meta_description.is.null,meta_description.eq.""');
          break;
        case 'missing_codes':
          query = query.or('sku.is.null,sku.eq.""').or('barcode.is.null,barcode.eq.""');
          break;
        case 'active':
          query = query.eq('is_active', true);
          break;
        case 'inactive':
          query = query.eq('is_active', false);
          break;
      }
    }

    if (params.stock_status) {
      if (params.stock_status === 'out_of_stock') {
        // Query products with stock 0 or less
        query = query.lte('stock', 0);
      } else if (params.stock_status === 'low_stock') {
        // Assume low stock is > 0 and <= 5
        query = query.gt('stock', 0).lte('stock', 5);
      }
    }
    
    if (description) query = query.ilike('description', `%${description}%`);
    if (featured !== null && featured !== undefined) query = query.eq('is_featured', featured);
    if (id) query = query.eq('id', id);
    if (params.ids && params.ids.length > 0) query = query.in('id', params.ids);
    if (name) query = query.ilike('name', `%${name}%`);
    if (price) query = query.eq('price', price);
    if (slug) query = query.eq('slug', slug);
    if (min_price !== undefined) query = query.gte('price', min_price);
    if (max_price !== undefined) query = query.lte('price', max_price);
    
    // Filtrado de stock removido temporalmente del query de Supabase ya que 
    // la tabla products no tiene la columna stock. 
    // Si se requiere filtro de stock, se debe consultar a view_products_inventory.
    
    if (params.q) {
      const queryStr = params.q.trim();
      if (queryStr) {
        const safeQuery = queryStr.replace(/[^\p{L}\p{N}\s-]/gu, '');
        const words = safeQuery.split(/\s+/).filter(w => w.length > 0);
        if (words.length > 0) {
          const tsQuery = words.map(w => `'${w}':*`).join(' & ');
          query = query.textSearch('search_tsv', tsQuery, { config: 'spanish' });
        }
      }
    }

    // Si hay query de texto, evitamos el sort por defecto (created_at) para que Postgres 
    // utilice el índice GIN en lugar de hacer un escaneo secuencial para ordenar.
    if (!params.q || params._sort) {
      query = query.order(params._sort || 'created_at', { ascending: params._order === 'asc' });
    }
    
    if (params.is_paginated !== false) {
      query = query.range(start, end);
    }

    return from(query as unknown as PromiseLike<{ data: Record<string, unknown>[], count: number, error: unknown }>).pipe(
      switchMap((res) => {
        const { data, count, error } = res;
        if (error) this.errorHandler.handleError(error, 'findWithFilters');

        const totalItems = count || 0;
        const pages = Math.max(1, Math.ceil(totalItems / _per_page));

        const rows = data || [];
        const toResponse = (products: Record<string, unknown>[]): ProductsResponse => ({
          pages,
          items: totalItems,
          data: products.map((product) => ProductMapper.mapFromDb(product, branch_id || undefined)),
        } as unknown as ProductsResponse);

        if (!params.public_stock || rows.length === 0) {
          return of(toResponse(rows));
        }

        return from(this.supabase.rpc('get_public_stock_batch', {
          p_product_ids: rows.map((product) => String(product['id'])),
          p_branch_id: branch_id ?? null,
        })).pipe(
          map(({ data: stockRows, error: stockError }) => {
            if (stockError) this.errorHandler.handleError(stockError, 'findWithFilters public stock');
            const publicStockRows = (stockRows || []) as Array<{
              product_id: string;
              branch_id: string | null;
              total_quantity: number;
            }>;
            const stockByProduct = new Map(
              publicStockRows.map((stock) => [stock.product_id, stock]),
            );
            const productsWithStock = rows.map((product) => {
              const stock = stockByProduct.get(String(product['id']));
              return {
                ...product,
                branch_stock: stock
                  ? [{ branch_id: stock.branch_id, quantity: stock.total_quantity }]
                  : [],
              };
            });
            return toResponse(productsWithStock);
          }),
        );
      })
    );
  }

  findLowStock(threshold: number = 5): Observable<Product[]> {
    const selectFields = `
      id, name, slug, price, retail_price, currency, cost_price, image_url, category_id, brand_id, 
      is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, branch_id,
      branch_stock:product_stock_per_branch(quantity, branch_id, min_stock_alert),
      variants:product_variants(*)
    `;

    const query = this.applyTenantFilter(
      this.supabase.from(this.tableName).select(selectFields)
    );

    return from(query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>).pipe(
      map((res) => {
        const { data, error } = res;
        if (error) this.errorHandler.handleError(error, 'findLowStock');
        return (data || [])
            .map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p))
            .filter((p: Product) => p.stock < threshold);
      })
    );
  }

  findAvailable(): Observable<Product[]> {
    const fetchAll = async (): Promise<Product[]> => {
      let allData: Product[] = [];
      let fromIdx = 0;
      let hasMore = true;
      const CHUNK = 1000;
      const select = `id, name, slug, price, is_active, is_global, stock, branch_id, variants:product_variants(*)`;

      while (hasMore) {
        const query = this.applyTenantFilter(this.supabase.from('products').select(select))
          .eq('is_active', true)
          .range(fromIdx, fromIdx + CHUNK - 1);
        
        const { data, error } = await (query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>);
        if (error) this.errorHandler.handleError(error, 'findAvailable');
        
        const products = (data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p));
        allData = [...allData, ...products];
        hasMore = products.length === CHUNK;
        fromIdx += CHUNK;
      }
      return allData;
    };
    return from(fetchAll());
  }

  getTopSellers(limit: number = 10, branch_id?: string): Observable<Product[]> {
    const activeBranchId = branch_id || (this.branchContextService ? this.branchContextService.getBranchId() : undefined);
    const selectFields = `id, name, slug, price, retail_price, currency, cost_price, image_url, category_id, brand_id, is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, branch_id, total_units_sold, branch_stock:product_stock_per_branch(quantity, branch_id, min_stock_alert), variants:product_variants(*)`;

    let query = this.applyTenantFilter(this.supabase.from(this.tableName).select(selectFields))
      .eq('is_active', true)
      .gt('total_units_sold', 0)
      .order('total_units_sold', { ascending: false })
      .limit(limit * 2);

    return from(query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>).pipe(
      map((res) => {
        const { data, error } = res;
        if (error) this.errorHandler.handleError(error, 'getTopSellers');

        let products = (data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p, activeBranchId || undefined));
        products = products.filter((p: Product) => (p.stock || 0) > 0);
        
        return products.slice(0, limit);
      })
    );
  }

    override getAll(params?: Record<string, unknown> | string): Observable<Product[]> {
    const paramBranchId = typeof params === 'string' ? params : (params?.['branch_id'] as string | undefined);
    const branch_id = (paramBranchId || (this.branchContextService ? this.branchContextService.getBranchId() : undefined)) as string | undefined;
    const fetchAll = async (): Promise<Product[]> => {
      let allData: Product[] = [];
      let fromIdx = 0;
      let hasMore = true;
      const CHUNK = 1000;
      const select = `id, name, slug, description, price, retail_price, sale_price, currency, cost_price, image_url, category_id, brand_id, is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, min_stock_alert, branch_id, media_metadata, gallery_urls, branch_stock:product_stock_per_branch(quantity, branch_id), variants:product_variants(*)`;

      while (hasMore) {
        let query = this.applyTenantFilter(this.supabase.from('products').select(select));
        const { data, error } = await (query.order('created_at', { ascending: false }).range(fromIdx, fromIdx + CHUNK - 1) as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>);
        if (error) this.errorHandler.handleError(error, 'getAll (Products)');
        
        const products = (data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p, branch_id));
        allData = [...allData, ...products];
        hasMore = products.length === CHUNK;
        fromIdx += CHUNK;
      }
      return allData;
    };
    return from(fetchAll());
  }

  getAllForImport(): Observable<ImportProductSummary[]> {
    const fetchAll = async (): Promise<ImportProductSummary[]> => {
      let allData: ImportProductSummary[] = [];
      let fromIdx = 0;
      let hasMore = true;
      const CHUNK = 1000;

      while (hasMore) {
        const query = this.applyTenantFilter(
          this.supabase.from('products').select('id, name, slug, sku, price, stock, branch_id, gallery_urls')
        ).range(fromIdx, fromIdx + CHUNK - 1);
        
        const { data, error } = await (query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>);
        if (error) this.errorHandler.handleError(error, 'getAllForImport');
        allData = [...allData, ...(data || []) as unknown as ImportProductSummary[]];
        hasMore = (data || []).length === CHUNK;
        fromIdx += CHUNK;
      }
      return allData;
    };
    return from(fetchAll());
  }

  bulkUpdatePrices(updates: BulkPriceUpdate[]): Observable<{ updated: number; errors: number }> {
    const processUpdates = async () => {
      let updated = 0;
      let errors = 0;
      const now = new Date().toISOString();
      for (const item of updates) {
        const payload: Record<string, unknown> = {
          price: item.price,
          updated_at: now,
        };
        if (item.newName !== undefined) payload['name'] = item.newName;
        if (item.description !== undefined) payload['description'] = item.description;
        if (item.stock !== undefined) payload['stock'] = item.stock;
        if (item.brand_id !== undefined) payload['brand_id'] = item.brand_id;
        if (item.category_id !== undefined) payload['category_id'] = item.category_id;
        if (item.model_id !== undefined) payload['model_id'] = item.model_id;
        if (item.image_url !== undefined) {
          payload['image_url'] = item.image_url;
          if (item.gallery_urls !== undefined) payload['gallery_urls'] = item.gallery_urls;
        }
        if (item.sku !== undefined) payload['sku'] = item.sku;
        if (item.barcode !== undefined) payload['barcode'] = item.barcode;
        if (item.cost_price !== undefined) payload['cost_price'] = item.cost_price;
        if (item.is_active !== undefined) payload['is_active'] = item.is_active;
        if (item.is_featured !== undefined) payload['is_featured'] = item.is_featured;

        const { error } = await this.supabase
          .from('products')
          .update(payload)
          .eq('id', item.id);
        if (error) errors++; else updated++;
      }
      return { updated, errors };
    };
    return from(processUpdates());
  }

  private storageService = inject(SupabaseStorageService);

  async uploadImage(file: File): Promise<string> {
    return this.storageService.uploadFile(file, 'products', 'public-assets', { context: 'LegacyProductUpload' });
  }

  upsertMany(products: Partial<Product>[]): Observable<Product[]> {
    const dataToUpsert = products.map(p => {
        const copy: Record<string, unknown> = { ...ProductMapper.mapToDb(p), tenant_id: this.tenantService.getTenantId(), updated_at: new Date().toISOString() };
        return copy;
    });
    // 👇 EQUIVALENTE A POSTMAN (PETICIÓN POST para crear/upsert):
    // POST https://<TU_SUPABASE_URL>/rest/v1/products
    return from((this.supabase.from('products').upsert(dataToUpsert).select() as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>)).pipe(
      map(({ data, error }) => {
        if (error) this.errorHandler.handleError(error, 'upsertMany');
        return (data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p));
      })
    );
  }

  updateMany(products: Partial<Product>[]): Observable<void> {
    const processPromise = async () => {
      for (const p of products) {
        if (p.id) {
          try {
            await firstValueFrom(this.update(p.id, p));
          } catch (e) {
            this.logger.warn(`[SupabaseProductRepository] Failed to update product ${p.id}`, e);
          }
        }
      }
    };
    return from(processPromise()).pipe(map(() => void 0));
  }

  bulkUpdateCategory(ids: string[], categoryId: string): Observable<void> {
    return this.bulkUpdateByIds(ids, { category_id: categoryId } as Partial<Product>);
  }

  bulkDelete(ids: string[]): Observable<void> {
    if (!ids.length) return from(Promise.resolve());

    const deletePromise = async () => {
      let query = this.supabase.from(this.tableName).delete().in('id', ids);
      query = this.applyTenantFilter(query);

      const { error } = await query;
      
      if (error) {
        // 23503 is foreign_key_violation
        if (error.code === '23503' || error.message.includes('foreign key constraint')) {
          this.logger.info(`[SupabaseProductRepository] Producto con historial detectado. Protegiendo datos históricos y pasando a estado Inactivo (soft-delete).`);
          await firstValueFrom(this.bulkUpdateByIds(ids, { is_active: false } as Partial<Product>));
        } else {
          this.errorHandler.handleError(error, `bulkDelete products`);
          throw error;
        }
      }
    };

    return from(deletePromise());
  }

  search(query: string, categoryId?: string): Observable<Product[]> {
    const queryStr = query.trim();
    if (!queryStr) return of([]);
    
    const safeQuery = queryStr.replace(/[^\p{L}\p{N}\s]/gu, '');
    const words = safeQuery.split(/\s+/).filter(w => w.length > 0);
    if (words.length === 0) return of([]);
    
    const tsQuery = words.map(w => `'${w}':*`).join(' & ');

    const selectFields = 'id, name, slug, description, price, retail_price, currency, cost_price, image_url, category_id, brand_id, is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, branch_id, media_metadata, gallery_urls, variants:product_variants(*)';
    let supabaseQuery = this.applyTenantFilter(this.supabase.from(this.tableName).select(selectFields))
      .eq('is_active', true);
    
    if (categoryId) {
      supabaseQuery = supabaseQuery.eq('category_id', categoryId);
    }

    // Use PostgreSQL Full Text Search for high-performance search with prefix wildcard
    supabaseQuery = supabaseQuery.textSearch('search_tsv', tsQuery, { config: 'spanish' });
    
    // Add a limit to prevent fetching massive amounts of data that cause timeouts
    supabaseQuery = supabaseQuery.limit(50);

    return new Observable<Product[]>(subscriber => {
      let isSubscribed = true;
      
      Promise.resolve(supabaseQuery).then(({ data, error }: { data: Record<string, unknown>[] | null, error: unknown }) => {
        if (!isSubscribed) return;
        
        if (error) {
          try {
            this.errorHandler.handleError(error, 'search');
          } catch (e) {
            subscriber.error(e);
          }
        } else {
          subscriber.next((data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p)));
          subscriber.complete();
        }
      }).catch((err: unknown) => {
        if (!isSubscribed) return;
        subscriber.error(err);
      });

      return () => {
        isSubscribed = false;
      };
    });
  }

  getPendingApprovals(): Observable<Product[]> {
    const selectFields = 'id, name, slug, description, price, retail_price, currency, cost_price, image_url, category_id, brand_id, is_active, is_featured, sku, barcode, created_at, updated_at, is_global, stock, branch_id, media_metadata, gallery_urls, variants:product_variants(*)';
    let query = this.applyTenantFilter(
      this.supabase.from(this.tableName)
        .select(selectFields)
        .eq('is_active', false)
    );
    return from(query as unknown as PromiseLike<{ data: Record<string, unknown>[] }>).pipe(map(({ data }) => (data || []).map((p: Record<string, unknown>) => ProductMapper.mapFromDb(p))));
  }

  approveProduct(id: string): Observable<void> {
    const query = this.applyTenantFilter(this.supabase.from(this.tableName).update({ is_active: true, is_global: true }))
      .eq('id', id);
    return from(query).pipe(map(() => void 0));
  }

  rejectProduct(id: string): Observable<void> {
    // 👇 EQUIVALENTE A POSTMAN (PETICIÓN DELETE para eliminar/rechazar):
    // DELETE https://<TU_SUPABASE_URL>/rest/v1/products?id=eq.<id>
    const query = this.applyTenantFilter(this.supabase.from(this.tableName).delete())
      .eq('id', id);
    return from(query).pipe(map(() => void 0));
  }

  getPendingApprovalsCount(): Observable<number> {
    let query = this.applyTenantFilter(
      this.supabase.from(this.tableName)
        .select('*', { count: 'exact', head: true })
        .eq('is_active', false)
    );
    return from(query as unknown as PromiseLike<{ count: number | null }>).pipe(map(({ count }) => count || 0));
  }

  getInventorySummary(branch_id?: string): Observable<{ totalItems: number, totalValue: number, lowStockCount: number }> {
    const fetchSummary = async () => {
        if (branch_id) {
            let query = this.applyTenantFilter(
                this.supabase.from('products')
                    .select('price, is_active, deleted_at, branch_id, is_global, branch_stock:product_stock_per_branch(quantity, min_stock_alert, branch_id)')
            )
            .eq('is_active', true)
            .is('deleted_at', null);

            const { data, error } = await (query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>);
            if (error) throw error;

            const results = data || [];
            
            // Un producto se considera "en inventario de la sucursal" si tiene stock asociado o si pertenece nativamente a la sucursal
            const branchProducts = results.filter((item: Record<string, unknown>) => {
                const bStock = item['branch_stock'];
                const hasStockEntry = bStock && Array.isArray(bStock) && bStock.some((s: Record<string, unknown>) => s['branch_id'] === branch_id);
                return item['branch_id'] === branch_id || hasStockEntry;
            });

            const totalItems = branchProducts.length;
            const totalValue = branchProducts.reduce((acc: number, item: Record<string, unknown>) => {
                const price = Number(item['price'] || 0);
                const bStock = item['branch_stock'];
                const stockList = bStock && Array.isArray(bStock) ? bStock : [];
                const branchStock = stockList.find((s: Record<string, unknown>) => s['branch_id'] === branch_id);
                const quantity = branchStock ? Number(branchStock['quantity'] || 0) : 0;
                return acc + (price * quantity);
            }, 0);

            const lowStockCount = branchProducts.filter((item: Record<string, unknown>) => {
                const bStock = item['branch_stock'];
                const stockList = bStock && Array.isArray(bStock) ? bStock : [];
                const branchStock = stockList.find((s: Record<string, unknown>) => s['branch_id'] === branch_id);
                if (!branchStock) return false;
                const quantity = Number(branchStock['quantity'] || 0);
                const threshold = Number(branchStock['min_stock_alert'] ?? 5);
                return quantity > 0 && quantity <= threshold;
            }).length;

            return { totalItems, totalValue, lowStockCount };
        } else {
            let query = this.supabase.from('view_products_inventory')
                .select('price, stock, min_stock_alert');
            
            // Note: view_products_inventory does not have tenant_id or is_active exposed.
            // If the view handles RLS, it filters automatically.

            const { data, error } = await (query as unknown as PromiseLike<{ data: Record<string, unknown>[], error: unknown }>);
            if (error) throw error;

            const results = data || [];
            const totalItems = results.length;
            const totalValue = results.reduce((acc: number, p: Record<string, unknown>) => acc + (Number(p['price'] || 0) * Number(p['stock'] || 0)), 0);
            const lowStockCount = results.filter((p: Record<string, unknown>) => {
                const stockVal = Number(p['stock'] || 0);
                const threshold = Number(p['min_stock_alert'] ?? 5);
                return stockVal > 0 && stockVal <= threshold;
            }).length;

            return { totalItems, totalValue, lowStockCount };
        }
    };
    return from(fetchSummary());
  }

  // --- MERCADO LIBRE ---
  syncWithMercadoLibre(id: string): Observable<{ success: boolean; ml_item_id: string }> {
    const fn = async () => {
      const { data, error } = await this.supabase.functions.invoke('ml-sync', {
        body: { product_id: id }
      });
      if (error) throw error;
      return data;
    };
    return from(fn());
  }
}
