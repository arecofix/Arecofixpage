import { Injectable, inject, signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, finalize, shareReplay, tap } from 'rxjs/operators';
import { ProductRepository } from '../../domain/repositories/product.repository';
import { Product } from '../../domain/entities/product.entity';
import { ProductsParams, ProductsResponse } from '@app/public/products/interfaces';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  totalItems?: number;
  totalPages?: number;
}

@Injectable({
  providedIn: 'root'
})
export class ProductsStore {
  private repository = inject(ProductRepository);

  // Cache para consultas de listas (clave: serialización de ProductsParams)
  private listCache = signal<Record<string, CacheEntry<Product[]>>>({});

  // Cache para detalles individuales (clave: productId)
  private detailCache = signal<Record<string, CacheEntry<Product>>>({});

  // Peticiones en curso deduplicadas por clave
  private listRequests = new Map<string, Observable<ProductsResponse>>();
  private detailRequests = new Map<string, Observable<Product | null>>();

  // Contador de peticiones activas (evita que una respuesta apague el loading de otra)
  private activeRequests = 0;

  // Generación de caché: invalida respuestas de peticiones iniciadas antes de clearCache()
  private cacheGeneration = 0;

  // Signals de estado
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // TTL (Time To Live) de la caché: 5 minutos para listas, 3 minutos para detalles
  private readonly LIST_TTL = 5 * 60 * 1000;
  private readonly DETAIL_TTL = 3 * 60 * 1000;

  private updateLoading(delta: 1 | -1): void {
    this.activeRequests = Math.max(0, this.activeRequests + delta);
    this.loading.set(this.activeRequests > 0);
  }

  private buildListCacheKey(params: ProductsParams): string {
    return JSON.stringify({
      page: params._page ?? 1,
      per_page: params._per_page ?? 20,
      q: params.q ?? '',
      category_id: params.category_id ?? '',
      category_ids: params.category_ids ?? [],
      brand_id: params.brand_id ?? '',
      branch_id: params.branch_id ?? '',
      sort: params._sort ?? '',
      order: params._order ?? '',
      include_inactive: Boolean(params.include_inactive),
      is_active: params.is_active ?? null,
      completeness_filter: params.completeness_filter ?? '',
      stock_status: params.stock_status ?? '',
      minimal: params.minimal ?? null,
      public_stock: Boolean(params.public_stock),
      description: params.description ?? '',
      name: params.name ?? '',
      price: params.price ?? null,
      min_price: params.min_price ?? null,
      max_price: params.max_price ?? null,
      featured: params.featured ?? params.is_featured ?? null,
      ids: params.ids ?? [],
      slug: params.slug ?? ''
    });
  }

  /**
   * Obtiene productos paginados con caché de Signals reactivos y deduplicación de peticiones.
   */
  getProductsPage(params: ProductsParams): Observable<ProductsResponse> {
    const cacheKey = this.buildListCacheKey(params);
    const cached = this.listCache()[cacheKey];
    const now = Date.now();

    if (cached && (now - cached.timestamp < this.LIST_TTL)) {
      return of({
        pages: cached.totalPages ?? 1,
        items: cached.totalItems !== undefined ? cached.totalItems : (cached.data?.length || 0),
        data: cached.data
      } as unknown as ProductsResponse);
    }

    const inFlight = this.listRequests.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const generation = this.cacheGeneration;
    this.error.set(null);
    this.updateLoading(1);

    const request$ = this.repository.findWithFilters(params).pipe(
      tap((response) => {
        if (generation !== this.cacheGeneration) return;
        this.listCache.update((currentCache) => ({
          ...currentCache,
          [cacheKey]: {
            data: response.data as Product[],
            timestamp: Date.now(),
            totalItems: response.items,
            totalPages: response.pages
          }
        }));
      }),
      catchError((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Error al obtener listado de productos.';
        this.error.set(message);
        return throwError(() => err);
      }),
      finalize(() => {
        this.listRequests.delete(cacheKey);
        this.updateLoading(-1);
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    this.listRequests.set(cacheKey, request$);
    return request$;
  }

  /**
   * Obtiene el detalle de un producto con caché y deduplicación de peticiones.
   */
  getProductDetail(id: string): Observable<Product | null> {
    const cached = this.detailCache()[id];
    const now = Date.now();

    if (cached && (now - cached.timestamp < this.DETAIL_TTL)) {
      return of(cached.data);
    }

    const inFlight = this.detailRequests.get(id);
    if (inFlight) {
      return inFlight;
    }

    const generation = this.cacheGeneration;
    this.error.set(null);
    this.updateLoading(1);

    const request$ = this.repository.getById(id).pipe(
      tap((product) => {
        if (product && generation === this.cacheGeneration) {
          this.detailCache.update((currentCache) => ({
            ...currentCache,
            [id]: {
              data: product,
              timestamp: Date.now()
            }
          }));
        }
      }),
      catchError((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Error al obtener detalle de producto.';
        this.error.set(message);
        return throwError(() => err);
      }),
      finalize(() => {
        this.detailRequests.delete(id);
        this.updateLoading(-1);
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    this.detailRequests.set(id, request$);
    return request$;
  }

  /**
   * Obtiene los productos más vendidos
   */
  getTopSellers(limit: number = 10, branch_id?: string): Observable<Product[]> {
    this.error.set(null);
    this.updateLoading(1);
    return this.repository.getTopSellers(limit, branch_id).pipe(
      catchError((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Error al obtener top sellers.';
        this.error.set(message);
        return throwError(() => err);
      }),
      finalize(() => {
        this.updateLoading(-1);
      })
    );
  }

  /**
   * Limpia la caché (por ejemplo, después de una inserción, modificación o eliminación).
   */
  clearCache(): void {
    this.cacheGeneration += 1;
    this.listCache.set({});
    this.detailCache.set({});
    this.listRequests.clear();
    this.detailRequests.clear();
  }

  /**
   * Invalida un detalle específico de la caché.
   */
  invalidateDetail(id: string): void {
    this.detailCache.update((currentCache) => {
      const copy = { ...currentCache };
      delete copy[id];
      return copy;
    });
  }
}
