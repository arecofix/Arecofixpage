import {
    ChangeDetectionStrategy,
    Component,
    DOCUMENT,
    OnDestroy,
    OnInit,
    Signal,
    computed,
    effect,
    inject,
    signal,
    untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
    Subject,
    debounceTime,
    distinctUntilChanged,
    filter,
    firstValueFrom,
    of,
    take,
    takeUntil,
} from 'rxjs';

import { CategoryService } from '@app/public/categories/services';
import { ProductService } from '@app/public/products/services';
import { Product, ProductsResponse } from '@app/public/products/interfaces';
import { ProductCard } from '@app/public/products/components';
import { Pagination, PaginationService, iPagination } from '@app/shared/components/pagination';
import { iCategory } from '@app/public/categories/interfaces';
import { BrandRepository } from '@app/features/products/domain/repositories/brand.repository';
import { Brand } from '@app/features/products/domain/entities/brand.entity';
import { CartService } from '@app/shared/services/cart.service';
import { TenantService } from '@app/core/services/tenant.service';

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */
const PAGE_SIZE = 12;
const CATEGORY_FETCH_PAGE_SIZE = 500;
const SEARCH_DEBOUNCE_MS = 400;
const FILTER_DEBOUNCE_MS = 600;
const REPUESTOS_SLUG = 'repuestos';
const SCHEMA_ID = 'repuestos-collection-schema';
const SKELETON_ITEMS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const REPUESTOS_KEYWORDS = [
    'repuesto', 'modulo', 'módulo', 'bateria', 'batería', 'display', 'screen', 'pantalla',
    'flex', 'pin', 'microfono', 'micrófono', 'camara', 'cámara', 'lente', 'touch', 'bandeja',
    'sim', 'buzzer', 'speaker', 'altavoz', 'parlante', 'vibrador', 'sensor', 'boton', 'tecla',
    'home', 'volumen', 'power', 'tapa', 'huella', 'placa',
] as const;

const EMPTY_PAGE: ProductsResponse = { data: [], items: 0, pages: 0, first: 1, last: 1 };

/* ------------------------------------------------------------------ */
/*  Tipos                                                              */
/* ------------------------------------------------------------------ */
type FilterKey = 'category' | 'brand' | 'price' | 'sort';
type FilterValue = string | number | null;

/** `Params` de Angular es `Record<string, any>`; lo restringimos. */
type RouteParams = Record<string, string | number | null>;

/** Query params que viajan al backend. */
type ProductQuery = Record<string, string | number | string[]>;

/** FIX #1: valor inicial tipado para que `toSignal` resuelva el overload. */
const EMPTY_ROUTE_PARAMS: RouteParams = {};

/** FIX #3: `params` en rxResource, no `request`. */
interface ProductsRequest {
    initialized: boolean;
    categoryIds: readonly string[];
    routeParams: RouteParams;
}

/* ================================================================== */
/*  Componente                                                         */
/* ================================================================== */
@Component({
    selector: 'app-repuestos',
    standalone: true,
    imports: [CommonModule, FormsModule, ProductCard, Pagination, RouterLink],
    templateUrl: './repuestos.html',
    styleUrl: './repuestos.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepuestosComponent implements OnInit, OnDestroy {
    /* ---------------- Dependencias ---------------- */
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly categoryService = inject(CategoryService);
    private readonly productService = inject(ProductService);
    private readonly brandRepo = inject(BrandRepository);
    private readonly cartService = inject(CartService);
    private readonly tenantService = inject(TenantService);
    private readonly document = inject(DOCUMENT);

    /* FIX #5: Title + Meta estándar en lugar de SeoService. */
    private readonly titleService = inject(Title);
    private readonly metaService = inject(Meta);

    public readonly paginationService = inject(PaginationService);

    /* ---------------- Expuesto al template ---------------- */
    readonly skeletonItems = SKELETON_ITEMS;

    /* ---------------- Estado ---------------- */
    readonly categories = signal<iCategory[]>([]);
    readonly brands = signal<Brand[]>([]);
    readonly repuestosCategoryIds = signal<readonly string[]>([]);
    readonly repuestosRootId = signal<string | null>(null);
    readonly isInitialized = signal(false);
    readonly initError = signal<string | null>(null);
    readonly searchQuery = signal('');
    readonly quickViewProduct = signal<Product | null>(null);

    /* ---------------- Ciclo de vida ---------------- */
    private readonly destroy$ = new Subject<void>();
    private readonly searchSubject = new Subject<string>();
    private readonly priceSubject = new Subject<number | null>();
    private readonly tenant$ = toObservable(this.tenantService.currentTenant);

    /** Índice padre → hijos para cálculo O(1) de descendientes. */
    private childIndex = new Map<string, iCategory[]>();

    /* ---------------- Ruta como signal ---------------- */
    /* FIX #1: `initialValue` tipado explícitamente + tipo de retorno anotado. */
    readonly routeParams: Signal<RouteParams> = toSignal(
        this.route.queryParams,
        { initialValue: EMPTY_ROUTE_PARAMS },
    );

    /* ---------------- Derivados ---------------- */
    readonly currentCategory = computed(() => String(this.routeParams()['category'] ?? 'all'));
    readonly currentBrand = computed(() => String(this.routeParams()['brand'] ?? 'all'));
    readonly currentMaxPrice = computed<number | null>(() => {
        const value = this.routeParams()['price'];
        return value != null && value !== '' ? Number(value) : null;
    });
    readonly currentSort = computed(() => String(this.routeParams()['sort'] ?? 'relevance'));
    readonly isQuickViewOpen = computed(() => this.quickViewProduct() !== null);

    readonly visibleCategories = computed(() => {
        const rootId = this.repuestosRootId();
        if (!rootId) return [];
        return this.categories().filter((c) => c.parent_id === rootId);
    });

    /* ---------------- Productos ---------------- */
    /* FIX #3: `params` (no `request`) + `stream({ params })`. */
    readonly productsRs = rxResource<ProductsResponse, ProductsRequest>({
        params: () => ({
            initialized: this.isInitialized(),
            categoryIds: this.repuestosCategoryIds(),
            routeParams: this.routeParams(),
        }),
        stream: ({ params }) => {
            if (!params.initialized || params.categoryIds.length === 0) {
                return of(EMPTY_PAGE);
            }
            return this.productService.getData(
                this.buildProductQuery(params.routeParams, params.categoryIds),
            );
        },
    });

    readonly paginationData = computed<iPagination | null>(() => {
        const data = this.productsRs.value();
        if (!data) return null;
        const { data: _products, ...pagination } = data;
        return pagination as iPagination;
    });

    /* ---------------- Constructor ---------------- */
    constructor() {
        this.bindSearchSync();
        this.bindDebouncedSearch();
        this.bindDebouncedPrice();
        this.bindSchemaEffect();
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
    }

    async ngOnInit(): Promise<void> {
        this.setSeo();
        await this.ensureTenantReady();
        await Promise.all([this.loadCategories(), this.loadBrands()]);
    }

    /* ==================================================================
     * Handlers de UI
     * ================================================================== */

    onSearch(term: string): void {
        this.searchQuery.set(term);
        this.searchSubject.next(term);
    }

    onPriceChange(value: number | null): void {
        this.priceSubject.next(value);
    }

    applyFilter(type: FilterKey, value: FilterValue): void {
        const queryParams: Record<string, string | number | null> = { _page: 1 };
        queryParams[type] = value === 'all' ? null : value;

        this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            queryParamsHandling: 'merge',
        });
    }

    resetFilters(): void {
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { category: null, brand: null, price: null, search: null, _page: 1 },
            queryParamsHandling: 'merge',
        });
    }

    openQuickView(product: Product): void {
        this.quickViewProduct.set(product);
    }

    closeQuickView(): void {
        this.quickViewProduct.set(null);
    }

    addToCart(product: Product): void {
        this.cartService.addToCart(product);
        this.closeQuickView();
    }

    /* ==================================================================
     * Carga inicial
     * ================================================================== */

    private async ensureTenantReady(): Promise<void> {
        if (this.tenantService.currentTenant()) return;
        await firstValueFrom(
            this.tenant$.pipe(
                filter((t): t is NonNullable<typeof t> => !!t),
                take(1),
            ),
        );
    }

    private async loadCategories(): Promise<void> {
        try {
            const res = await firstValueFrom(
                this.categoryService.getData({ _page: 1, _per_page: CATEGORY_FETCH_PAGE_SIZE }),
            );
            const allCategories = res.data as iCategory[];
            this.categories.set(allCategories);
            this.childIndex = this.buildChildIndex(allCategories);

            const { ids, rootId, error } = this.resolveRepuestosCategories(allCategories);

            if (error) {
                this.initError.set(error);
            } else {
                this.repuestosRootId.set(rootId);
                this.repuestosCategoryIds.set(ids);
                this.initError.set(null);
            }
        } catch {
            this.initError.set('No se pudieron cargar las categorías de repuestos.');
        } finally {
            this.isInitialized.set(true);
        }
    }

    private async loadBrands(): Promise<void> {
        try {
            const brands = await firstValueFrom(
                this.brandRepo.getAll({ column: 'name', ascending: true }),
            );
            this.brands.set(brands);
        } catch {
            this.brands.set([]);
        }
    }

    /* ==================================================================
     * Lógica de categorías
     * ================================================================== */

    private resolveRepuestosCategories(allCategories: iCategory[]): {
        ids: string[];
        rootId: string | null;
        error: string | null;
    } {
        const ids = new Set<string>();
        let rootId: string | null = null;

        const repuestosCat = allCategories.find(
            (c) => c.slug.toLowerCase() === REPUESTOS_SLUG,
        );

        if (repuestosCat) {
            rootId = repuestosCat.id;
            this.getAllChildIds(repuestosCat.id).forEach((id) => ids.add(id));
        } else {
            const matches = allCategories.filter((c) =>
                REPUESTOS_KEYWORDS.some(
                    (k) =>
                        c.name.toLowerCase().includes(k) || c.slug.toLowerCase().includes(k),
                ),
            );
            if (matches.length > 0) {
                rootId = matches[0].id;
                matches.forEach((cat) =>
                    this.getAllChildIds(cat.id).forEach((id) => ids.add(id)),
                );
            }
        }

        if (ids.size === 0) {
            return { ids: [], rootId: null, error: 'No se encontraron categorías de repuestos.' };
        }
        return { ids: Array.from(ids), rootId, error: null };
    }

    private buildChildIndex(categories: iCategory[]): Map<string, iCategory[]> {
        const index = new Map<string, iCategory[]>();
        for (const c of categories) {
            if (!c.parent_id) continue;
            const list = index.get(c.parent_id) ?? [];
            list.push(c);
            index.set(c.parent_id, list);
        }
        return index;
    }

    /** BFS: incluye el propio id + todos sus descendientes. */
    private getAllChildIds(parentId: string): string[] {
        const result: string[] = [parentId];
        const queue: string[] = [parentId];

        while (queue.length > 0) {
            const current = queue.shift()!;
            const children = this.childIndex.get(current) ?? [];
            for (const child of children) {
                result.push(child.id);
                queue.push(child.id);
            }
        }
        return result;
    }

    /* ==================================================================
     * Query de productos
     * ================================================================== */

    private buildProductQuery(
        params: RouteParams,
        defaultCategoryIds: readonly string[],
    ): ProductQuery {
        const page = Number(params['_page']) || 1;
        const search = params['search'] as string | undefined;
        const categoryId = params['category'] as string | undefined;
        const brandId = params['brand'] as string | undefined;
        const maxPrice = params['price'];
        const sort = (params['sort'] as string | undefined) ?? 'relevance';

        /* FIX #4: defaults para evitar `string | undefined` en índices. */
        const sortParts =
            sort === 'relevance' ? (['created_at', 'desc'] as const) : sort.split('-');
        const sortField = sortParts[0] ?? 'created_at';
        const sortOrder = sortParts[1] ?? 'desc';

        const query: ProductQuery = {
            _page: page,
            _per_page: PAGE_SIZE,
            _sort: sortField,
            _order: sortOrder,
        };

        if (search) query['q'] = search;
        if (brandId && brandId !== 'all') query['brand_id'] = brandId;
        if (maxPrice) query['max_price'] = maxPrice;

        query['category_ids'] =
            categoryId && categoryId !== 'all'
                ? this.getAllChildIds(categoryId)
                : [...defaultCategoryIds];

        return query;
    }

    /* ==================================================================
     * Bindings reactivos
     * ================================================================== */

    private bindSearchSync(): void {
        effect(() => {
            const urlSearch = String(this.routeParams()['search'] ?? '');
            untracked(() => {
                if (urlSearch !== this.searchQuery()) {
                    this.searchQuery.set(urlSearch);
                }
            });
        });
    }

    private bindDebouncedSearch(): void {
        this.searchSubject
            .pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntil(this.destroy$))
            .subscribe((term) => {
                this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: { search: term || null, _page: 1 },
                    queryParamsHandling: 'merge',
                });
            });
    }

    private bindDebouncedPrice(): void {
        this.priceSubject
            .pipe(debounceTime(FILTER_DEBOUNCE_MS), distinctUntilChanged(), takeUntil(this.destroy$))
            .subscribe((price) => {
                this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: { price: price || null, _page: 1 },
                    queryParamsHandling: 'merge',
                });
            });
    }

    private bindSchemaEffect(): void {
        effect(() => {
            const data = this.productsRs.value();
            if (data) this.injectCollectionSchema(data);
        });
    }

    /* ==================================================================
     * SEO + Structured Data
     * ================================================================== */

    /* FIX #5: Title/Meta estándar. */
    private setSeo(): void {
        this.titleService.setTitle('Repuestos para Celulares | Envíos a Todo el País');
        this.metaService.updateTag({
            name: 'description',
            content:
                'Repuestos para celulares en Marcos Paz y todo el país: módulos, baterías, pines de carga, cámaras y más. Precios para técnicos y envíos nacionales.',
        });
    }

    private injectCollectionSchema(products: ProductsResponse): void {
        this.document.getElementById(SCHEMA_ID)?.remove();

        const schema = {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Repuestos para celulares',
            description: 'Catálogo de repuestos profesionales para celulares en Argentina.',
            mainEntity: {
                '@type': 'ItemList',
                numberOfItems: products.items,
                itemListElement: products.data.slice(0, 10).map((p, i) => ({
                    '@type': 'ListItem',
                    position: i + 1,
                    name: p.name,
                })),
            },
        };

        const script = this.document.createElement('script');
        script.id = SCHEMA_ID;
        script.type = 'application/ld+json';
        script.textContent = JSON.stringify(schema);
        this.document.head.appendChild(script);
    }
}