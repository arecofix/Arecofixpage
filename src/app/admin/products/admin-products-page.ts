import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  QueryList,
  ViewChildren,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Product } from '@app/features/products/domain/entities/product.entity';
import { Brand } from '@app/features/products/domain/entities/brand.entity';
import { Category } from '@app/features/products/domain/entities/category.entity';
import { AdminProductService } from './services/admin-product.service';
import { AdminProductImportService, ImportReport } from './services/admin-product-import.service';
import { Pagination } from '@app/shared/components/pagination/pagination';
import { CommonModule } from '@angular/common';
import { BulkEditModalComponent } from './components/bulk-edit-modal/bulk-edit-modal.component';
import { ImportResultModalComponent } from './components/import-result-modal/import-result-modal.component';
import { MetaValidationModalComponent } from './components/meta-validation-modal/meta-validation-modal.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';

import { TranslationService } from '@app/core/services/translation.service';
import { NotificationService } from '@app/core/services/notification.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { BranchService } from '@app/core/services/branch.service';
import { ImgFallbackDirective } from '@app/shared/directives/img-fallback.directive';
import { FormatPricePipe } from '@app/shared/pipes/format-price.pipe';
import { ProductsParams } from '@app/shared/interfaces/product.interface';

type SortOrder = 'name_asc' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc';
type CombinedFilterValue = `sort_${SortOrder}` | 'filter_low_stock' | 'filter_out_of_stock';

@Component({
  selector: 'app-admin-products-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    Pagination,
    BulkEditModalComponent,
    ImportResultModalComponent,
    MetaValidationModalComponent,
    ImgFallbackDirective,
    FormatPricePipe,
  ],
  templateUrl: './admin-products-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminProductsPage implements OnInit {
  private readonly productService = inject(AdminProductService);
  private readonly productImportService = inject(AdminProductImportService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly branchContextService = inject(BranchContextService);
  private readonly branchService = inject(BranchService);
  private readonly notificationService = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly t = inject(TranslationService).t;

  public readonly isLibreriaZaona = computed(() => {
    const branch = this.branchService.currentBranch();
    return (
      branch?.slug?.toLowerCase()?.includes('zaona') ||
      branch?.name?.toLowerCase()?.includes('zaona')
    );
  });

  // ─── Signals ──────────────────────────────────────────
  public readonly products = signal<Product[]>([]);
  public readonly brands = signal<Brand[]>([]);
  public readonly categories = signal<Category[]>([]);
  public readonly searchQuery = signal<string>('');
  public readonly selectedCategoryId = signal<string>('all');
  public readonly selectedBrandId = signal<string>('all');
  public readonly completenessFilter = signal<string>('all');
  public readonly stockFilter = signal<string>('all');
  public readonly sortOrder = signal<SortOrder>('name_asc');
  public readonly combinedFilter = signal<string>('sort_name_asc');

  // Selection
  public readonly selectedIds = signal<Set<string>>(new Set());
  public readonly isBulkModalOpen = signal(false);
  public readonly bulkInitialTab = signal<'edit' | 'delete'>('edit');

  // Pagination
  public readonly currentPage = signal<number>(1);
  public readonly itemsPerPage = signal<number>(20);
  public readonly totalItems = signal<number>(0);
  public readonly inventorySummary = signal({ totalItems: 0, totalValue: 0, lowStockCount: 0 });

  // UI State
  public readonly loading = signal<boolean>(false);
  public readonly importing = signal<boolean>(false);
  public readonly importProgress = signal<string>('');
  public readonly error = signal<string | null>(null);

  // Import result
  public readonly importReport = signal<ImportReport | null>(null);
  public readonly showImportResult = signal<boolean>(false);

  public readonly savingStock = signal<boolean>(false);

  // Meta validation
  public readonly validationResults = signal<{ id: string; name: string; issues: string[] }[]>([]);
  public readonly showValidationModal = signal<boolean>(false);
  public readonly validating = signal<boolean>(false);

  // Marketing modal
  public readonly isMarketingModalOpen = signal<boolean>(false);

  // Stock editing
  public readonly editingStock = signal<string | null>(null);
  public readonly tempStock = signal<number>(0);

  // Soft delete
  public readonly productToDelete = signal<Product | null>(null);
  public readonly deletingProduct = signal<boolean>(false);

  // Stock history
  public readonly selectedProductForHistory = signal<Product | null>(null);
  public readonly stockHistoryLogs = signal<
    import('@app/features/products/domain/entities/stock-history.entity').StockHistory[]
  >([]);
  public readonly loadingHistory = signal<boolean>(false);

  // ML Sync
  public readonly syncingMl = signal<string | null>(null);

  // ViewChildren for stock input focus (reemplaza autofocus frágil)
  @ViewChildren('stockInput') private stockInputs?: QueryList<ElementRef<HTMLInputElement>>;

  private readonly searchSubject = new Subject<string>();

  constructor() {
    this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
      const page = params['_page'] ? Number(params['_page']) : 1;
      const q = params['q'] || '';
      this.currentPage.set(page || 1);
      if (q && q !== this.searchQuery()) {
        this.searchQuery.set(q);
      }
      this.loadData();
    });

    this.searchSubject
      .pipe(takeUntilDestroyed(), debounceTime(400), distinctUntilChanged())
      .subscribe((query) => {
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { q: query || null, _page: 1 },
          queryParamsHandling: 'merge',
        });
      });

    // React to branch changes globally
    effect(() => {
      const branchId = this.branchContextService.currentBranchId();
      // Leer branchId para trackear el signal, pero ejecutar loadData en untracked
      // para no crear dependencias con otros signals leídos dentro de loadData().
      untracked(() => {
        if (branchId !== undefined) {
          this.loadData();
        }
      });
    });
  }

  // ─── Computed ─────────────────────────────────────────
  public readonly paginatedProducts = computed(() => this.products());

  public readonly totalPages = computed(() =>
    Math.ceil(this.totalItems() / this.itemsPerPage())
  );

  public readonly isAllSelected = computed(() => {
    const pageItems = this.paginatedProducts();
    if (pageItems.length === 0) return false;
    const selected = this.selectedIds();
    return pageItems.every((p) => selected.has(p.id));
  });

  public readonly selectedIdsList = computed(() => Array.from(this.selectedIds()));

  async ngOnInit(): Promise<void> {
    // La carga inicial la maneja el subscribe de queryParams en el constructor.
  }

  // ─── Teclado: ESC cierra el modal abierto ─────────────
  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.isMarketingModalOpen()) {
      this.isMarketingModalOpen.set(false);
      return;
    }
    if (this.productToDelete()) {
      this.cancelDeleteProduct();
      return;
    }
    if (this.selectedProductForHistory()) {
      this.closeStockHistory();
      return;
    }
    if (this.isBulkModalOpen()) {
      this.isBulkModalOpen.set(false);
      return;
    }
    if (this.showValidationModal()) {
      this.showValidationModal.set(false);
      return;
    }
    if (this.showImportResult()) {
      this.onImportResultClose();
      return;
    }
  }

  // ─── Búsqueda ─────────────────────────────────────────
  onSearchChange(query: string): void {
    this.searchQuery.set(query);
    this.searchSubject.next(query);
  }

  // ─── Carga ────────────────────────────────────────────
  private loadRequestId = 0;

  async loadData(): Promise<void> {
    const requestId = ++this.loadRequestId;
    this.loading.set(true);
    try {
      void this.loadSummary();

      if (this.brands().length === 0 || this.categories().length === 0) {
        const [brands, categories] = await Promise.all([
          this.productService.getBrands(),
          this.productService.getCategories(),
        ]);
        if (requestId !== this.loadRequestId) return;
        this.brands.set(brands);
        this.categories.set(categories);
      }

      const sortMap: Record<SortOrder, { column: string; order: 'asc' | 'desc' }> = {
        name_asc: { column: 'name', order: 'asc' },
        price_asc: { column: 'price', order: 'asc' },
        price_desc: { column: 'price', order: 'desc' },
        stock_asc: { column: 'stock', order: 'asc' },
        stock_desc: { column: 'stock', order: 'desc' },
      };

      const currentSort = sortMap[this.sortOrder()] ?? sortMap.name_asc;

      const response = await this.productService.getProductsPaginated({
        _page: this.currentPage(),
        _per_page: this.itemsPerPage(),
        q: this.searchQuery(),
        category_id: this.selectedCategoryId() !== 'all' ? this.selectedCategoryId() : undefined,
        brand_id: this.selectedBrandId() !== 'all' ? this.selectedBrandId() : undefined,
        completeness_filter:
          this.completenessFilter() !== 'all'
            ? (this.completenessFilter() as ProductsParams['completeness_filter'])
            : undefined,
        stock_status:
          this.stockFilter() !== 'all'
            ? (this.stockFilter() as ProductsParams['stock_status'])
            : undefined,
        _sort: currentSort.column,
        _order: currentSort.order,
        include_inactive: true,
      });

      if (requestId !== this.loadRequestId) return;
      this.products.set((response.data ?? []) as unknown as Product[]);
      this.totalItems.set(response.items ?? 0);
    } catch (e: unknown) {
      if (requestId !== this.loadRequestId) return;
      this.error.set(this.toMessage(e, 'Error al cargar datos'));
    } finally {
      if (requestId === this.loadRequestId) {
        this.loading.set(false);
        this.cdr.detectChanges();
      }
    }
  }

  async loadSummary(): Promise<void> {
    try {
      const summary = await this.productService.getInventorySummary();
      this.inventorySummary.set(summary);
    } catch (e) {
      console.error('Error loading inventory summary', e);
    }
  }

  // ─── Filtros ──────────────────────────────────────────
  onCombinedFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.combinedFilter.set(value);

    if (value.startsWith('sort_')) {
      this.sortOrder.set(value.replace('sort_', '') as SortOrder);
      this.stockFilter.set('all');
    } else if (value.startsWith('filter_')) {
      this.stockFilter.set(value.replace('filter_', ''));
      this.sortOrder.set('name_asc');
    }

    this.currentPage.set(1);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { _page: 1 },
      queryParamsHandling: 'merge',
    });
    this.loadData();
  }

  onCategoryChange(event: Event): void {
    this.selectedCategoryId.set((event.target as HTMLSelectElement).value);
    this.currentPage.set(1);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { _page: 1 },
      queryParamsHandling: 'merge',
    });
    this.loadData();
  }

  onBrandChange(event: Event): void {
    this.selectedBrandId.set((event.target as HTMLSelectElement).value);
    this.currentPage.set(1);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { _page: 1 },
      queryParamsHandling: 'merge',
    });
    this.loadData();
  }

  onCompletenessFilterChange(event: Event): void {
    this.completenessFilter.set((event.target as HTMLSelectElement).value);
    this.currentPage.set(1);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { _page: 1 },
      queryParamsHandling: 'merge',
    });
    this.loadData();
  }

  // ─── Selección ────────────────────────────────────────
  toggleSelectAll(): void {
    const pageItems = this.paginatedProducts();
    const currentSelected = new Set(this.selectedIds());
    const allOnPageSelected = this.isAllSelected();

    if (allOnPageSelected) {
      pageItems.forEach((p) => currentSelected.delete(p.id));
    } else {
      pageItems.forEach((p) => currentSelected.add(p.id));
    }
    this.selectedIds.set(currentSelected);
  }

  toggleSelection(id: string): void {
    const currentSelected = new Set(this.selectedIds());
    if (currentSelected.has(id)) {
      currentSelected.delete(id);
    } else {
      currentSelected.add(id);
    }
    this.selectedIds.set(currentSelected);
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  openBulkEdit(): void {
    this.bulkInitialTab.set('edit');
    this.isBulkModalOpen.set(true);
  }

  openBulkDelete(): void {
    this.bulkInitialTab.set('delete');
    this.isBulkModalOpen.set(true);
  }

  async onBulkEditSuccess(): Promise<void> {
    this.clearSelection();
    await this.loadData();
  }

  // ─── Export / Import ──────────────────────────────────
  async exportProducts(): Promise<void> {
    try {
      await this.productImportService.exportUnifiedCatalogCSV();
      this.notificationService.showSuccess('Catálogo exportado correctamente');
    } catch (e: unknown) {
      this.error.set('Error al exportar: ' + this.toMessage(e, 'desconocido'));
      this.notificationService.showError(this.error()!);
    }
  }

  async exportMetaCatalog(): Promise<void> {
    return this.exportProducts();
  }

  async runMetaValidation(): Promise<void> {
    this.validating.set(true);
    this.error.set(null);
    try {
      const results = await this.productImportService.validateProductsForMeta();
      this.validationResults.set(results);
      this.showValidationModal.set(true);
    } catch (e: unknown) {
      this.error.set('Error al validar: ' + this.toMessage(e, 'desconocido'));
      this.notificationService.showError(this.error()!);
    } finally {
      this.validating.set(false);
      this.cdr.detectChanges();
    }
  }

  async copyToClipboard(val: string): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      this.notificationService.showError('El portapapeles no está disponible en este navegador');
      return;
    }
    try {
      await navigator.clipboard.writeText(val);
      this.notificationService.showSuccess('URL copiada al portapapeles');
    } catch {
      this.notificationService.showError('No se pudo copiar la URL');
    }
  }

  async importProducts(event: Event): Promise<void> {
    const target = event.target as HTMLInputElement;
    const file: File | undefined = target.files?.[0];
    target.value = '';

    if (!file) return;

    try {
      this.importing.set(true);
      this.importProgress.set('Leyendo CSV y cargando inventario actual…');
      this.error.set(null);
      this.cdr.detectChanges();

      const report = await this.productImportService.importProductsFromCSV(file);

      this.importProgress.set('');
      this.importReport.set(report);
      this.showImportResult.set(true);
      this.cdr.detectChanges();
    } catch (e: unknown) {
      this.error.set('Error al importar: ' + this.toMessage(e, 'desconocido'));
      this.notificationService.showError(this.error()!);
      this.importProgress.set('');
    } finally {
      this.importing.set(false);
      this.cdr.detectChanges();
    }
  }

  async onImportResultClose(): Promise<void> {
    this.showImportResult.set(false);
    this.importReport.set(null);
    await this.loadData();
  }

  // ─── Stock inline ─────────────────────────────────────
  startStockEdit(productId: string, currentStock: number): void {
    this.editingStock.set(productId);
    this.tempStock.set(currentStock);
    this.cdr.detectChanges();
    // Reemplaza el autofocus frágil del template: espera al render y enfoca
    setTimeout(() => {
      const input = this.stockInputs?.first;
      if (input) {
        input.nativeElement.focus();
        input.nativeElement.select();
      }
    }, 0);
  }

  async saveStock(productId: string): Promise<void> {
    if (this.savingStock()) return;

    const newStock = this.tempStock();
    if (newStock < 0) {
      this.error.set('El stock no puede ser negativo');
      this.notificationService.showError(this.error()!);
      return;
    }

    this.savingStock.set(true);
    try {
      await this.productService.updateProduct(productId, { stock: newStock });
      this.products.update((products) =>
        products.map((p) => (p.id === productId ? { ...p, stock: newStock } : p))
      );
      this.editingStock.set(null);
      this.error.set(null);
    } catch (e: unknown) {
      this.error.set('Error al actualizar stock: ' + this.toMessage(e, 'desconocido'));
      this.notificationService.showError(this.error()!);
    } finally {
      this.savingStock.set(false);
      this.cdr.detectChanges();
    }
  }

  cancelStockEdit(): void {
    this.editingStock.set(null);
    this.tempStock.set(0);
  }

  // ─── Borrado ──────────────────────────────────────────
  confirmDeleteProduct(product: Product, event?: Event): void {
    event?.stopPropagation();
    this.productToDelete.set(product);
  }

  cancelDeleteProduct(): void {
    this.productToDelete.set(null);
  }

  async executeDeleteProduct(): Promise<void> {
    const product = this.productToDelete();
    if (!product || this.deletingProduct()) return;

    this.deletingProduct.set(true);
    try {
      await this.productService.softDeleteProduct(product.id);
      this.products.update((prods) =>
        prods.map((p) => (p.id === product.id ? { ...p, is_active: false } : p))
      );
      this.productToDelete.set(null);
      this.loadSummary();
      this.notificationService.showSuccess('Producto eliminado');
    } catch (e: unknown) {
      this.error.set(this.toMessage(e, 'Error al eliminar producto'));
      this.notificationService.showError(this.error()!);
    } finally {
      this.deletingProduct.set(false);
      this.cdr.detectChanges();
    }
  }

  // ─── Historial de stock ───────────────────────────────
  openStockHistory(product: Product, event?: Event): void {
    event?.stopPropagation();
    this.selectedProductForHistory.set(product);
    this.loadingHistory.set(true);
    this.productService
      .getStockHistory(product.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (logs) => {
          this.stockHistoryLogs.set(logs);
          this.loadingHistory.set(false);
          this.cdr.detectChanges();
        },
        error: () => {
          this.stockHistoryLogs.set([]);
          this.loadingHistory.set(false);
          this.cdr.detectChanges();
        },
      });
  }

  closeStockHistory(): void {
    this.selectedProductForHistory.set(null);
    this.stockHistoryLogs.set([]);
  }

  // ─── ML sync ──────────────────────────────────────────
  async syncWithMercadoLibre(product: Product): Promise<void> {
    if (this.syncingMl() === product.id) return;
    this.syncingMl.set(product.id);
    this.error.set(null);

    try {
      const result = await this.productService.syncWithMercadoLibre(product.id);

      this.products.update((products) =>
        products.map((p) =>
          p.id === product.id
            ? {
              ...p,
              ml_sync_status: 'synced',
              ml_item_id: result.ml_item_id,
              ml_last_sync: new Date().toISOString(),
            }
            : p
        )
      );

      this.notificationService.showSuccess('Producto sincronizado: ' + result.ml_item_id);
    } catch (e: unknown) {
      this.error.set('Error al sincronizar con Mercado Libre: ' + this.toMessage(e, 'desconocido'));
      this.notificationService.showError(this.error()!);
      this.products.update((products) =>
        products.map((p) => (p.id === product.id ? { ...p, ml_sync_status: 'error' } : p))
      );
    } finally {
      this.syncingMl.set(null);
      this.cdr.detectChanges();
    }
  }

  // ─── Helpers ──────────────────────────────────────────
  private toMessage(e: unknown, fallback: string): string {
    if (e instanceof Error) return e.message || fallback;
    if (typeof e === 'string') return e;
    return fallback;
  }
}