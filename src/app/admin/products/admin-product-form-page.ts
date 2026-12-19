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
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';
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

  private errorClearTimer: ReturnType<typeof setTimeout> | null = null;
  private referenceExchangeRateDirty = false;
  private referenceExchangeRateFromProduct = false;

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
    weight: null as number | null,
    dimensions: { length: 0, width: 0, height: 0 } as Dimensions,
    seo_keywords: '',
    sale_price: null as number | null,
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
        this.formVal.branch_id = this.resolveDefaultBranchId();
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
    if (this.errorClearTimer !== null) {
      clearTimeout(this.errorClearTimer);
      this.errorClearTimer = null;
    }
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
            if (!this.referenceExchangeRateDirty && !this.referenceExchangeRateFromProduct) {
              this.formVal.reference_exchange_rate = rate;
            }
            this.cdr.markForCheck();
          }
        },
        error: () => {
          this.exchangeRate.set(1240);
          if (!this.referenceExchangeRateDirty && !this.referenceExchangeRateFromProduct) {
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
    const productReferenceRate =
      data.reference_exchange_rate ??
      (typeof specs['reference_exchange_rate'] === 'number' ? specs['reference_exchange_rate'] : undefined);
    this.referenceExchangeRateFromProduct =
      typeof productReferenceRate === 'number' &&
      Number.isFinite(productReferenceRate) &&
      productReferenceRate > 0;

    this.formVal = {
      sku: data.sku || '',
      barcode: data.barcode || '',
      name: data.name || '',
      slug: data.slug || '',
      description: data.description || '',
      stock: this.toNumberOr(data.stock, 0),
      min_stock_alert: this.toNumberOr(data.min_stock_alert ?? specs['min_stock_alert'], 5),
      brand_id: data.brand_id || '',
      category_id: data.category_id || '',
      is_active: data.is_active ?? true,
      is_featured: data.is_featured ?? false,
      is_global: data.is_global ?? !data.branch_id,
      branch_id: data.branch_id || '',
      model_id: data.model_id || '',
      specifications: specs,
      images,
      cost_price: this.toNumberOr(data.cost_price, 0),
      meta_title: data.meta_title || '',
      meta_description: data.meta_description || '',
      og_image: data.og_image || '',
      ml_category_id: data.ml_category_id || (specs['ml_category_id'] as string) || '',
      offer_start_date: data.offer_start_date ? data.offer_start_date.substring(0, 16) : '',
      offer_end_date: data.offer_end_date ? data.offer_end_date.substring(0, 16) : '',
      warranty_days: this.toNumberOr(data.warranty_days ?? specs['warranty_days'], 0),
      tax_percentage: this.toNumberOr(data.tax_percentage ?? specs['tax_percentage'], 21),
      weight: this.toOptionalNumber(data.weight ?? specs['weight']),
      dimensions: this.safeDimensions(rawDimensions),
      seo_keywords: data.seo_keywords || (specs['seo_keywords'] as string) || '',
      sale_price: this.toOptionalNumber(data.sale_price ?? specs['sale_price']),
      reference_exchange_rate: this.referenceExchangeRateFromProduct
        ? this.toNumberOr(productReferenceRate, this.exchangeRate())
        : this.exchangeRate(),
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
      variants: (data.variants ?? []).map((variant, index) => this.normalizeVariant(variant, index)),
    };
  }

  private normalizeVariant(variant: Partial<ProductVariant>, index: number): VariantItem {
    const rawAttributes = variant.attributes;
    const attributes = rawAttributes && typeof rawAttributes === 'object' && !Array.isArray(rawAttributes)
      ? { ...rawAttributes }
      : {};
    return {
      ...variant,
      id: typeof variant.id === 'string' && variant.id.length > 0
        ? variant.id
        : `temp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      name: typeof variant.name === 'string' ? variant.name : '',
      sku: typeof variant.sku === 'string' ? variant.sku : '',
      barcode: typeof variant.barcode === 'string' ? variant.barcode : '',
      price: this.toOptionalNumber(variant.price) ?? undefined,
      stock: this.toNumberOr(variant.stock, 0),
      attributes,
      is_active: variant.is_active !== false,
    };
  }

  private toNumberOr(value: unknown, fallback: number): number {
    if (value === null || value === undefined || value === '') return fallback;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private toOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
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

  private validateSalePrice(salePrice: number | null, price: number): string | null {
    if (salePrice === null) return null;
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      return 'El precio de oferta debe ser un número mayor o igual a 0.';
    }
    if (salePrice > price) {
      return 'El precio de oferta no puede superar el precio de venta.';
    }
    return null;
  }

  private validateVariants(): string | null {
    for (let index = 0; index < this.formVal.variants.length; index++) {
      const variant = this.formVal.variants[index];
      const label = `Variante ${index + 1}`;
      if (typeof variant.name !== 'string' || variant.name.trim().length === 0) {
        return `${label}: el nombre es obligatorio.`;
      }
      const stock = Number(variant.stock);
      if (!Number.isInteger(stock) || stock < 0) {
        return `${label}: el stock debe ser un número entero mayor o igual a 0.`;
      }
      const rawPrice: unknown = variant.price;
      if (rawPrice !== null && rawPrice !== undefined && String(rawPrice).trim() !== '') {
        const price = Number(rawPrice);
        if (!Number.isFinite(price) || price < 0) {
          return `${label}: el precio debe ser mayor o igual a 0.`;
        }
      }
    }
    return null;
  }

  private toVariantPayload(variant: VariantItem): Partial<ProductVariant> {
    const payload: Partial<ProductVariant> = {
      id: variant.id,
      name: variant.name.trim(),
      stock: this.toNumberOr(variant.stock, 0),
      attributes: variant.attributes && typeof variant.attributes === 'object' && !Array.isArray(variant.attributes)
        ? variant.attributes
        : {},
      is_active: Boolean(variant.is_active),
    };
    const sku = typeof variant.sku === 'string' ? variant.sku.trim() : '';
    if (sku) payload.sku = sku;
    const barcode = typeof variant.barcode === 'string' ? variant.barcode.trim() : '';
    if (barcode) payload.barcode = barcode;
    if (typeof variant.image_url === 'string' && variant.image_url.trim()) {
      payload.image_url = variant.image_url.trim();
    }
    const price = this.toOptionalNumber(variant.price);
    if (price !== null) payload.price = price;
    return payload;
  }

  private toIsoDate(value: string | null | undefined): string | null {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return null;
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  private resolveDefaultBranchId(): string {
    const contextBranchId = this.branchContextService.getBranchId();
    if (
      contextBranchId &&
      contextBranchId !== TENANT_CONSTANTS.FALLBACK_ID &&
      contextBranchId !== TENANT_CONSTANTS.DEFAULT_BRANCH_ID
    ) {
      return contextBranchId;
    }
    return this.branches()[0]?.id ?? '';
  }

  onReferenceExchangeRateChange(value: number | null): void {
    this.referenceExchangeRateDirty = true;
    this.formVal.reference_exchange_rate = this.toNumberOr(value, 0);
    this.cdr.markForCheck();
  }

  // P0 fix 1.3: al marcar is_global, limpiar branch_id
  onIsGlobalChange(value: boolean): void {
    this.formVal.is_global = value;
    if (value) {
      this.formVal.branch_id = '';
    } else if (!this.formVal.branch_id) {
      this.formVal.branch_id = this.resolveDefaultBranchId();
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
      this.formVal.slug = this.productService.slugify(this.formVal.name.trim());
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
    if (this.errorClearTimer !== null) {
      clearTimeout(this.errorClearTimer);
    }
    this.errorClearTimer = setTimeout(() => {
      this.errorClearTimer = null;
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

    const formVal = this.formVal;
    const priceValue = Number(this.price());
    const currencyValue = this.currency();
    const salePrice = this.toOptionalNumber(formVal.sale_price);
    const salePriceError = this.validateSalePrice(salePrice, priceValue);
    if (salePriceError) {
      this.error.set(salePriceError);
      this.notificationService.showError(salePriceError);
      this.cdr.markForCheck();
      return;
    }
    const variantError = this.validateVariants();
    if (variantError) {
      this.error.set(variantError);
      this.notificationService.showError(variantError);
      this.cdr.markForCheck();
      return;
    }

    this.saving.set(true);
    this.error.set(null);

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

    const slug = formVal.slug?.trim() || this.productService.slugify(formVal.name.trim());
    const primaryImageUrl = formVal.images[0]?.url ?? null;

    const specifications: Record<string, unknown> = {
      ...(formVal.specifications || {}),
      condition: formVal.condition || 'Nuevo',
      warranty_type: formVal.warranty_type || 'Sin garantía',
      includes_tax: Boolean(formVal.includes_tax),
      free_shipping: Boolean(formVal.free_shipping),
      supplier_id: formVal.supplier_id ? formVal.supplier_id.trim() : null,
      reference_exchange_rate: this.toOptionalNumber(formVal.reference_exchange_rate),
      tags: formVal.tags
        ? formVal.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      ml_category_id: formVal.ml_category_id ? formVal.ml_category_id.trim() : null,
    };

    const minStockAlert = this.toNumberOr(formVal.min_stock_alert, 5);
    const taxPercentage = this.toNumberOr(formVal.tax_percentage, 21);
    const costPrice = this.toNumberOr(formVal.cost_price, 0);
    const warrantyDays = this.toNumberOr(formVal.warranty_days, 0);
    const weight = this.toOptionalNumber(formVal.weight);

    const payload: Partial<Product> = {
      name: formVal.name.trim(),
      slug,
      sku: formVal.sku?.trim() || null,
      barcode: formVal.barcode?.trim() || null,
      description: formVal.description?.trim() || '',
      price: priceValue,
      currency: currencyValue,
      stock: this.toNumberOr(formVal.stock, 0),
      min_stock_alert: minStockAlert,
      brand_id: formVal.brand_id || null,
      category_id: formVal.category_id || null,
      is_active: Boolean(formVal.is_active),
      is_featured: Boolean(formVal.is_featured),
      is_global: Boolean(formVal.is_global),
      branch_id: formVal.is_global ? null : formVal.branch_id || null,
      model_id: formVal.model_id || null,
      specifications,
      image_url: primaryImageUrl,
      cost_price: costPrice,
      meta_title: formVal.meta_title?.trim() || formVal.name?.trim() || null,
      meta_description:
        formVal.meta_description?.trim() ||
        (formVal.description ? formVal.description.substring(0, 160).trim() : null),
      og_image: formVal.og_image?.trim() || primaryImageUrl,

      offer_start_date: this.toIsoDate(formVal.offer_start_date),
      offer_end_date: this.toIsoDate(formVal.offer_end_date),
      warranty_days: warrantyDays,
      tax_percentage: taxPercentage,
      weight,
      dimensions: formVal.dimensions || { length: 0, width: 0, height: 0 },
      seo_keywords: formVal.seo_keywords?.trim() || null,
      sale_price: salePrice,

      variants: formVal.variants.map((variant) => ({
        ...this.toVariantPayload(variant),
        id: variant.id as string,
      }) as unknown as ProductVariant),
    };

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
