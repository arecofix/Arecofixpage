import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AdminProductService } from './services/admin-product.service';
import { ProductImagesManagerComponent } from './components/product-images-manager/product-images-manager.component';
import { NotificationService } from '@app/core/services/notification.service';
import { Brand } from '@app/features/products/domain/entities/brand.entity';
import { Product, ProductVariant } from '@app/features/products/domain/entities/product.entity';
import { Category } from '@app/features/products/domain/entities/category.entity';
import { Branch } from '@app/shared/interfaces/branch.interface';
import { AdminLayout } from '@app/admin/layout/admin-layout';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { validateProductData } from '@app/features/products/domain/schemas/product.schema';
import { GsmService } from '@app/public/gsm/services/gsm.service';
import { formatPrice } from '@app/shared/utils/price-formatter.util';

type Currency = 'ARS' | 'USD';

interface ImageItem {
  url: string;
  color?: string;
  order?: number;
}

interface Dimensions {
  length: number;
  width: number;
  height: number;
}

interface VariantItem extends Partial<ProductVariant> {
  id: string;
  name: string;
  stock: number;
  attributes: Record<string, unknown>;
  is_active: boolean;
}

@Component({
  selector: 'app-admin-product-form-page',
  standalone: true,
  imports: [FormsModule, RouterLink, ProductImagesManagerComponent],
  templateUrl: './admin-product-form-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminProductFormPage implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(AdminProductService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly notificationService = inject(NotificationService);
  private readonly adminLayout = inject(AdminLayout, { optional: true });
  private readonly branchContextService = inject(BranchContextService);
  private readonly gsmService = inject(GsmService);
  private readonly destroyRef = inject(DestroyRef);

  // ─── Estado ───────────────────────────────────────────
  id: string | null = null;

  // P0 fix 1.1: price y currency como signals → preview reactivo
  readonly price = signal<number>(0);
  readonly currency = signal<Currency>('ARS');

  readonly exchangeRate = signal<number>(1240);
  readonly priceValidationError = signal<string | null>(null);

  readonly previewMainPrice = computed(() => {
    return formatPrice(Number(this.price()), this.currency());
  });

  readonly previewConvertedPrice = computed(() => {
    const price = Number(this.price());
    const rate = this.exchangeRate();

    if (!price || price <= 0 || !rate) return null;

    if (this.currency() === 'USD') {
      return formatPrice(price * rate, 'ARS', { prefix: '⇄ ' });
    }
    return formatPrice(price / rate, 'USD', { prefix: '⇄ ' });
  });

  // ─── Estado del formulario (sin price/currency) ──────
  formVal = {
    sku: '',
    barcode: '',
    name: '',
    slug: '',
    description: '',
    stock: 0,
    min_stock_alert: 5,
    brand_id: '',
    category_id: '',
    is_active: true,
    is_featured: false,
    is_global: true,
    branch_id: '',
    model_id: '',
    specifications: {} as Record<string, unknown>,
    images: [] as ImageItem[],
    cost_price: 0,
    meta_title: '',
    meta_description: '',
    og_image: '',
    ml_category_id: '',

    offer_start_date: '',
    offer_end_date: '',
    warranty_days: 0,
    tax_percentage: 21,
    weight: 0,
    dimensions: { length: 0, width: 0, height: 0 } as Dimensions,
    seo_keywords: '',
    sale_price: 0,
    reference_exchange_rate: 1240,
    free_shipping: false,
    supplier_id: '',
    condition: 'Nuevo',
    warranty_type: 'Sin garantía',
    includes_tax: true,
    tags: '',

    variants: [] as VariantItem[],
  };

  // ─── Recursos ─────────────────────────────────────────
  readonly brands = signal<Brand[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly branches = signal<Branch[]>([]);

  // ─── UI State ─────────────────────────────────────────
  readonly loading = signal<boolean>(true);
  readonly saving = signal<boolean>(false);
  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);

  // ─── Lifecycle ────────────────────────────────────────
  async ngOnInit(): Promise<void> {
    if (this.adminLayout) {
      this.adminLayout.isMainMenuOpen.set(false);
    }

    this.loadExchangeRate();

    try {
      const [brands, categories, branches] = await Promise.all([
        this.productService.getBrands(),
        this.productService.getCategories(),
        this.productService.getBranches(),
      ]);

      this.brands.set(brands);
      this.categories.set(categories);
      this.branches.set(branches);

      this.id = this.route.snapshot.paramMap.get('id');

      if (this.id) {
        await this.loadProductForEdit(this.id);
      } else {
        this.formVal.branch_id = this.branchContextService.getBranchId() || '';
        this.formVal.reference_exchange_rate = this.exchangeRate();
      }
    } catch (e: unknown) {
      this.reportError(e, 'Error al cargar datos');
    } finally {
      this.loading.set(false);
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void {
    if (this.adminLayout) {
      this.adminLayout.isMainMenuOpen.set(true);
    }
  }

  // ─── Carga ────────────────────────────────────────────
  private loadExchangeRate(): void {
    this.gsmService
      .getUsdtRate()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rate) => {
          if (rate && rate > 0) {
            this.exchangeRate.set(rate);
            if (!this.id || !this.formVal.reference_exchange_rate) {
              this.formVal.reference_exchange_rate = rate;
            }
            this.cdr.markForCheck();
          }
        },
        error: () => {
          this.exchangeRate.set(1240);
          if (!this.id || !this.formVal.reference_exchange_rate) {
            this.formVal.reference_exchange_rate = 1240;
          }
        },
      });
  }

  private async loadProductForEdit(id: string): Promise<void> {
    const data = await this.productService.getProduct(id);
    if (!data) return;

    // P0 fix 1.1: cargar price/currency en signals
    this.price.set(data.price ?? 0);
    this.currency.set((data.currency as Currency) || 'ARS');

    const specs = data.specifications ?? {};
    const mediaMetadata = data.media_metadata ?? [];

    const metadataByUrl = new Map(
      mediaMetadata
        .filter((image) => typeof image.url === 'string' && image.url.trim().length > 0)
        .map((image) => [image.url.trim(), image] as const)
    );

    const primaryImageUrl = typeof data.image_url === 'string' ? data.image_url.trim() : '';
    const galleryImageUrls = (data.gallery_urls ?? [])
      .map((url) => url.trim())
      .filter((url) => url.length > 0);

    const canonicalImageUrls = [
      ...new Set([primaryImageUrl, ...galleryImageUrls].filter(Boolean)),
    ];

    const imageUrls = canonicalImageUrls.length > 0
      ? canonicalImageUrls
      : [...metadataByUrl.keys()];

    const images = imageUrls.map((url) => {
      const metadata = metadataByUrl.get(url);
      return { ...metadata, url, color: metadata?.color ?? '' };
    });

    const rawDimensions = data.dimensions ?? specs['dimensions'];

    this.formVal = {
      sku: data.sku || '',
      barcode: data.barcode || '',
      name: data.name || '',
      slug: data.slug || '',
      description: data.description || '',
      stock: data.stock || 0,
      min_stock_alert: data.min_stock_alert ?? 5,
      brand_id: data.brand_id || '',
      category_id: data.category_id || '',
      is_active: data.is_active ?? true,
      is_featured: data.is_featured ?? false,
      is_global: data.is_global ?? true,
      branch_id: data.branch_id || '',
      model_id: data.model_id || '',
      specifications: specs,
      images,
      cost_price: data.cost_price || 0,
      meta_title: data.meta_title || '',
      meta_description: data.meta_description || '',
      og_image: data.og_image || '',
      ml_category_id: data.ml_category_id || (specs['ml_category_id'] as string) || '',
      offer_start_date: data.offer_start_date ? data.offer_start_date.substring(0, 16) : '',
      offer_end_date: data.offer_end_date ? data.offer_end_date.substring(0, 16) : '',
      warranty_days: data.warranty_days ?? (specs['warranty_days'] as number) ?? 0,
      tax_percentage: data.tax_percentage ?? (specs['tax_percentage'] as number) ?? 21,
      weight: data.weight ?? (specs['weight'] as number) ?? 0,
      dimensions: this.safeDimensions(rawDimensions),
      seo_keywords: data.seo_keywords || (specs['seo_keywords'] as string) || '',
      sale_price: data.sale_price ?? (specs['sale_price'] as number) ?? 0,
      reference_exchange_rate:
        data.reference_exchange_rate ??
        (specs['reference_exchange_rate'] as number) ??
        this.exchangeRate(),
      free_shipping: data.free_shipping ?? (specs['free_shipping'] as boolean) ?? false,
      supplier_id: data.supplier_id || (specs['supplier_id'] as string) || '',
      condition: data.condition || (specs['condition'] as string) || 'Nuevo',
      warranty_type: data.warranty_type || (specs['warranty_type'] as string) || 'Sin garantía',
      includes_tax: data.includes_tax ?? (specs['includes_tax'] as boolean) ?? true,
      tags: data.tags
        ? data.tags.join(', ')
        : Array.isArray(specs['tags'])
          ? (specs['tags'] as string[]).join(', ')
          : '',
      variants: (data.variants ?? []) as VariantItem[],
    };
  }

  private safeDimensions(raw: unknown): Dimensions {
    if (!raw || typeof raw !== 'object') {
      return { length: 0, width: 0, height: 0 };
    }
    const d = raw as Partial<Dimensions>;
    return {
      length: Number(d.length) || 0,
      width: Number(d.width) || 0,
      height: Number(d.height) || 0,
    };
  }

  // ─── Handlers de precio/moneda ────────────────────────
  onPriceChanged(value: number | string | null): void {
    const num = value === null || value === '' ? 0 : Number(value);
    this.price.set(Number.isFinite(num) ? num : 0);
    this.validatePriceField();
    this.cdr.markForCheck();
  }

  setCurrency(curr: Currency): void {
    this.currency.set(curr);
    this.validatePriceField();
    this.cdr.markForCheck();
  }

  validatePriceField(): boolean {
    const price = Number(this.price());

    if (!Number.isFinite(price)) {
      this.priceValidationError.set('El precio debe ser un valor numérico.');
      return false;
    }
    if (price <= 0) {
      this.priceValidationError.set('El precio debe ser mayor a 0.');
      return false;
    }
    const curr = this.currency();
    if (curr !== 'ARS' && curr !== 'USD') {
      this.priceValidationError.set('Debe seleccionar una moneda válida (ARS o USD).');
      return false;
    }

    this.priceValidationError.set(null);
    return true;
  }

  // P0 fix 1.3: al marcar is_global, limpiar branch_id
  onIsGlobalChange(value: boolean): void {
    this.formVal.is_global = value;
    if (value) {
      this.formVal.branch_id = '';
    }
    this.cdr.markForCheck();
  }

  // ─── Teclado ──────────────────────────────────────────
  // P0 fix 1.2: solo Ctrl+S. Se eliminó Enter global.
  @HostListener('document:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 's') {
      event.preventDefault();
      if (!this.saving()) {
        this.save();
      }
    }
  }

  // ─── Acciones auxiliares ──────────────────────────────
  generateBarcode(): void {
    const sku = this.formVal.sku;
    this.formVal.barcode = sku || `GEN-${Date.now()}`;
    this.cdr.markForCheck();
  }

  generateSlug(): void {
    if (this.formVal.name) {
      this.formVal.slug = this.productService.slugify(this.formVal.name);
      this.cdr.markForCheck();
    }
  }

  addVariant(): void {
    this.formVal.variants.push({
      id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      name: '',
      sku: '',
      barcode: '',
      price: undefined,
      stock: 0,
      attributes: {},
      is_active: true,
    });
    this.cdr.markForCheck();
  }

  removeVariant(index: number): void {
    this.formVal.variants.splice(index, 1);
    this.cdr.markForCheck();
  }

  handleUploadError(msg: string): void {
    this.error.set(msg);
    this.cdr.markForCheck();
    setTimeout(() => {
      this.error.set(null);
      this.cdr.markForCheck();
    }, 3000);
  }

  // ─── Guardar ──────────────────────────────────────────
  async save(): Promise<void> {
    if (!this.validatePriceField()) {
      this.error.set(this.priceValidationError());
      this.notificationService.showError(
        this.priceValidationError() || 'Corrija los datos de precio y moneda.'
      );
      this.cdr.markForCheck();
      return;
    }

    this.saving.set(true);
    this.error.set(null);

    const formVal = this.formVal;
    const priceValue = Number(this.price());
    const currencyValue = this.currency();

    const validation = validateProductData({
      name: formVal.name?.trim(),
      description: formVal.description?.trim() || null,
      price: priceValue,
      cost:
        formVal.cost_price !== null && formVal.cost_price !== undefined
          ? Number(formVal.cost_price)
          : null,
      stock: Number(formVal.stock),
      minStock: Number(formVal.min_stock_alert ?? 0),
      sku: formVal.sku?.trim() || null,
      categoryId: formVal.category_id || null,
      supplierId: formVal.supplier_id || null,
      imageUrl: formVal.images.length > 0 ? formVal.images[0].url : null,
      isActive: Boolean(formVal.is_active),
    });

    if (!validation.success) {
      this.error.set(validation.firstError || 'El formulario contiene errores de validación.');
      this.saving.set(false);
      this.cdr.markForCheck();
      return;
    }

    const slug = formVal.slug?.trim() || this.productService.slugify(formVal.name);
    const primaryImageUrl = formVal.images[0]?.url ?? null;

    const specifications: Record<string, unknown> = {
      ...(formVal.specifications || {}),
      condition: formVal.condition || 'Nuevo',
      warranty_type: formVal.warranty_type || 'Sin garantía',
      includes_tax: Boolean(formVal.includes_tax),
      free_shipping: Boolean(formVal.free_shipping),
      supplier_id: formVal.supplier_id ? formVal.supplier_id.trim() : null,
      reference_exchange_rate: formVal.reference_exchange_rate
        ? Number(formVal.reference_exchange_rate)
        : null,
      tags: formVal.tags
        ? formVal.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      ml_category_id: formVal.ml_category_id ? formVal.ml_category_id.trim() : null,
    };

    const payload: Partial<Product> = {
      name: formVal.name.trim(),
      slug,
      description: formVal.description?.trim() || '',
      price: priceValue,
      currency: currencyValue,
      stock: Number(formVal.stock) || 0,
      min_stock_alert: Number(formVal.min_stock_alert) || 5,
      brand_id: formVal.brand_id || null,
      category_id: formVal.category_id || null,
      is_active: Boolean(formVal.is_active),
      is_featured: Boolean(formVal.is_featured),
      is_global: Boolean(formVal.is_global),
      branch_id: formVal.is_global ? null : formVal.branch_id || null,
      model_id: formVal.model_id || null,
      specifications,
      image_url: primaryImageUrl,
      cost_price: Number(formVal.cost_price) || 0,
      meta_title: formVal.meta_title?.trim() || formVal.name?.trim() || null,
      meta_description:
        formVal.meta_description?.trim() ||
        (formVal.description ? formVal.description.substring(0, 160).trim() : null),
      og_image: formVal.og_image?.trim() || primaryImageUrl,

      offer_start_date: formVal.offer_start_date
        ? new Date(formVal.offer_start_date).toISOString()
        : null,
      offer_end_date: formVal.offer_end_date
        ? new Date(formVal.offer_end_date).toISOString()
        : null,
      warranty_days: Number(formVal.warranty_days) || 0,
      tax_percentage: Number(formVal.tax_percentage) || 21,
      weight: formVal.weight ? Number(formVal.weight) : null,
      dimensions: formVal.dimensions || { length: 0, width: 0, height: 0 },
      seo_keywords: formVal.seo_keywords?.trim() || null,
      sale_price: formVal.sale_price ? Number(formVal.sale_price) : undefined,

      variants: formVal.variants as ProductVariant[],
    };

    if (formVal.sku) payload.sku = formVal.sku.trim();
    if (formVal.barcode) payload.barcode = formVal.barcode.trim();

    if (Array.isArray(formVal.images) && formVal.images.length > 0) {
      payload.gallery_urls = formVal.images.map((img) => img.url);
      payload.media_metadata = formVal.images;
    } else {
      payload.gallery_urls = [];
      payload.media_metadata = [];
    }

    try {
      if (this.id) {
        await this.productService.updateProduct(this.id, payload);
        this.notificationService.showSuccess('Producto actualizado correctamente');
      } else {
        await this.productService.createProduct(payload);
        this.notificationService.showSuccess('Producto creado correctamente');
      }
      this.router.navigate(['/admin/products']);
    } catch (e: unknown) {
      this.reportError(e, 'Error al guardar producto');
    } finally {
      this.saving.set(false);
      this.cdr.markForCheck();
    }
  }

  private reportError(e: unknown, fallback: string): void {
    const msg = e instanceof Error ? e.message : String(e);
    this.error.set(msg || fallback);
    this.notificationService.showError(this.error() || fallback);
    console.error(fallback, e);
  }
}