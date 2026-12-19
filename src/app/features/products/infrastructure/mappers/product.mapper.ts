import { Product, ProductVariant } from '../../domain/entities/product.entity';
import { environment } from '@env/environment';

export class ProductMapper {
  /**
   * Set of strictly valid database column names on public.products table.
   * Prevents PostgREST PGRST204 errors when inserting/updating.
   * Note: search_tsv is GENERATED ALWAYS STORED and must NOT be in insert/update payloads.
   */
  private static readonly VALID_DB_COLUMNS = new Set<string>([
    'id',
    'sku',
    'name',
    'slug',
    'description',
    'price',
    'sale_price',
    'min_stock_alert',
    'category_id',
    'brand_id',
    'model_id',
    'image_url',
    'gallery_urls',
    'specifications',
    'is_featured',
    'is_active',
    'created_at',
    'updated_at',
    'barcode',
    'currency',
    'tenant_id',
    'is_global',
    'deleted_at',
    'cost_price',
    'media_metadata',
    'stock',
    'branch_id',
    'total_units_sold',
    'meta_title',
    'meta_description',
    'og_image',
    'has_variants',
    'variant_options',
    'offer_start_date',
    'offer_end_date',
    'warranty_days',
    'tax_percentage',
    'weight',
    'dimensions',
    'seo_keywords',
    'cross_sell_products'
  ]);

  private static readonly SPEC_ATTRIBUTE_FIELDS = [
    'condition',
    'warranty_type',
    'includes_tax',
    'free_shipping',
    'supplier_id',
    'reference_exchange_rate',
    'tags',
    'ml_category_id'
  ] as const;

  private static asRecord(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private static toFiniteNumber(value: unknown, fallback = 0): number {
    if (value === null || value === undefined || value === '') return fallback;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private static toOptionalNumber(value: unknown): number | undefined {
    if (value === null || value === undefined || value === '') return undefined;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private static sanitizeImageUrl(url: unknown): string {
    let sanitized = '';
    if (!url) return '';
    if (typeof url === 'string') {
      if (url.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(url) as { url?: unknown };
          sanitized = typeof parsed.url === 'string' ? parsed.url : '';
        } catch {
          sanitized = url;
        }
      } else {
        sanitized = url;
      }
    } else if (typeof url === 'object') {
      const parsedUrl = (url as { url?: unknown }).url;
      sanitized = typeof parsedUrl === 'string' ? parsedUrl : '';
    } else {
      sanitized = String(url);
    }

    if (sanitized && !sanitized.startsWith('http') && sanitized !== '_' && sanitized !== 'null' && !sanitized.startsWith('assets/')) {
      const encodedPath = sanitized.split('/').map((s: string) => encodeURIComponent(s)).join('/');
      return `${environment.supabaseUrl}/storage/v1/object/public/public-assets/${encodedPath}`;
    }

    return sanitized;
  }

  private static normalizeGalleryUrls(primaryImage: unknown, gallery: unknown): string[] {
    const candidates = Array.isArray(gallery) ? gallery : gallery ? [gallery] : [];
    const primaryUrl = this.sanitizeImageUrl(primaryImage);
    const orderedUrls = [primaryUrl, ...candidates.map((image) => this.sanitizeImageUrl(image))];
    return [...new Set(orderedUrls.filter((url) => url.length > 0))];
  }

  private static normalizeMediaMetadata(value: unknown): NonNullable<Product['media_metadata']> {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
      .map((item) => {
        const url = typeof item['url'] === 'string' ? item['url'] : '';
        const color = typeof item['color'] === 'string' ? item['color'] : undefined;
        const order = this.toOptionalNumber(item['order']);
        return order !== undefined ? { url, color, order } : { url, color };
      })
      .filter((item) => item.url.length > 0);
  }

  private static normalizeTags(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter((tag): tag is string => typeof tag === 'string')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }

  private static normalizeVariant(rawVariant: Record<string, unknown>): ProductVariant {
    const isLegacyVariant = ['sku_variante', 'precio_adicional', 'stock_disponible', 'atributos'].some(
      (field) => rawVariant[field] !== undefined
    );
    if (isLegacyVariant) {
      const legacyAttributes = this.asRecord(rawVariant['atributos']);
      return {
        id: String(rawVariant['id'] ?? ''),
        product_id: String(rawVariant['product_id'] ?? ''),
        name: typeof legacyAttributes['name'] === 'string' ? legacyAttributes['name'] : 'Default',
        sku: rawVariant['sku_variante'] != null ? String(rawVariant['sku_variante']) : undefined,
        price: this.toOptionalNumber(rawVariant['precio_adicional']) ?? 0,
        stock: this.toFiniteNumber(rawVariant['stock_disponible']),
        attributes: legacyAttributes,
        is_active: true,
        created_at: String(rawVariant['created_at'] ?? ''),
        updated_at: String(rawVariant['updated_at'] ?? '')
      };
    }

    const attributes = this.asRecord(rawVariant['attributes']);
    return {
      id: String(rawVariant['id'] ?? ''),
      product_id: String(rawVariant['product_id'] ?? ''),
      tenant_id: rawVariant['tenant_id'] != null ? String(rawVariant['tenant_id']) : undefined,
      name: String(rawVariant['name'] ?? ''),
      sku: rawVariant['sku'] != null ? String(rawVariant['sku']) : undefined,
      barcode: rawVariant['barcode'] != null ? String(rawVariant['barcode']) : undefined,
      price: this.toOptionalNumber(rawVariant['price']),
      stock: this.toFiniteNumber(rawVariant['stock']),
      attributes,
      is_active: rawVariant['is_active'] !== false,
      image_url: rawVariant['image_url'] != null ? String(rawVariant['image_url']) : undefined,
      created_at: String(rawVariant['created_at'] ?? ''),
      updated_at: String(rawVariant['updated_at'] ?? '')
    };
  }

  private static normalizeVariants(value: unknown): ProductVariant[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
      .map((item) => this.normalizeVariant(item));
  }

  private static parseDimensions(p: Record<string, unknown>): { length: number; width: number; height: number } | undefined {
    const rawDimensions = p['dimensions'];
    if (rawDimensions && typeof rawDimensions === 'object' && !Array.isArray(rawDimensions)) {
      const d = rawDimensions as Record<string, unknown>;
      return {
        length: this.toFiniteNumber(d['length'] ?? d['largo']),
        width: this.toFiniteNumber(d['width'] ?? d['ancho']),
        height: this.toFiniteNumber(d['height'] ?? d['alto'])
      };
    }
    if (p['largo_cm'] !== undefined) {
      return {
        length: this.toFiniteNumber(p['largo_cm']),
        width: this.toFiniteNumber(p['ancho_cm']),
        height: this.toFiniteNumber(p['alto_cm'])
      };
    }
    return undefined;
  }

  private static buildSpecifications(raw: Record<string, unknown>): Record<string, unknown> {
    const specifications: Record<string, unknown> = {
      ...this.asRecord(raw['specifications'])
    };
    for (const field of this.SPEC_ATTRIBUTE_FIELDS) {
      if (raw[field] !== undefined) {
        specifications[field] = raw[field];
      }
    }
    return specifications;
  }

  private static sanitizeDimensions(value: unknown): unknown {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const d = value as Record<string, unknown>;
      return {
        length: this.toFiniteNumber(d['length']),
        width: this.toFiniteNumber(d['width']),
        height: this.toFiniteNumber(d['height'])
      };
    }
    return value;
  }

  private static stripComputedFields(dbObj: Record<string, unknown>): void {
    delete dbObj['retail_price'];
    delete dbObj['search_tsv'];
    delete dbObj['variants'];
    delete dbObj['branch_stock'];
    delete dbObj['branches'];
    delete dbObj['convertedPrice'];
    delete dbObj['category_name'];
  }

  static mapFromDb(p: Record<string, unknown>, branchIdOrOptions?: string | { branchId?: string }): Product {
    const branchId = typeof branchIdOrOptions === 'object' && branchIdOrOptions !== null
      ? branchIdOrOptions.branchId
      : branchIdOrOptions;
    const isFeatured = Boolean(p['is_featured'] ?? p['is_destacado'] ?? false);
    const branchStockList = Array.isArray(p['branch_stock'])
      ? p['branch_stock'].filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
      : [];
    let displayedStock = 0;

    if (branchId) {
      const specificBranch = branchStockList.find((branch) => branch['branch_id'] === branchId);
      if (specificBranch) {
        displayedStock = this.toFiniteNumber(specificBranch['quantity']);
      } else if (branchStockList.length === 0 && (p['is_global'] || !p['branch_id'] || p['branch_id'] === branchId)) {
        displayedStock = this.toFiniteNumber(p['stock']);
      } else {
        displayedStock = 0;
      }
    } else if (branchStockList.length > 0) {
      displayedStock = branchStockList.reduce(
        (acc: number, curr: Record<string, unknown>) => acc + this.toFiniteNumber(curr['quantity']),
        0
      );
    } else {
      displayedStock = this.toFiniteNumber(p['stock']);
    }

    // gallery_urls is the full ordered image set; image_url remains its primary-image alias.
    const primaryImageUrl = this.sanitizeImageUrl(p['image_url']);
    const sanitizedGallery = this.normalizeGalleryUrls(primaryImageUrl, p['gallery_urls']);
    const specs = this.asRecord(p['specifications']);
    const parsedDimensions = this.parseDimensions(p);

    const salePrice = p['sale_price'] !== null && p['sale_price'] !== undefined
      ? this.toOptionalNumber(p['sale_price'])
      : this.toOptionalNumber(p['precio_oferta']);
    const warrantyDays = p['warranty_days'] !== null && p['warranty_days'] !== undefined
      ? this.toOptionalNumber(p['warranty_days'])
      : this.toOptionalNumber(p['garantia_meses']);
    const taxPercentage = p['tax_percentage'] !== null && p['tax_percentage'] !== undefined
      ? this.toOptionalNumber(p['tax_percentage'])
      : this.toOptionalNumber(p['porcentaje_impuesto']);
    const weight = p['weight'] !== null && p['weight'] !== undefined
      ? this.toOptionalNumber(p['weight'])
      : this.toOptionalNumber(p['peso_kg']);
    const rawTags = specs['tags'] ?? p['etiquetas_tags'] ?? [];
    const rawVariants = p['variants'] ?? p['product_variants'];

    return {
      id: p['id'] as string,
      tenant_id: p['tenant_id'] as string | undefined,
      branch_id: (p['branch_id'] as string | null | undefined) ?? null,
      name: p['name'] as string,
      slug: p['slug'] as string,
      description: p['description'] as string,
      price: this.toFiniteNumber(p['price']),
      retail_price: this.toOptionalNumber(p['retail_price']),
      image_url: primaryImageUrl,
      gallery_urls: sanitizedGallery,
      media_metadata: this.normalizeMediaMetadata(p['media_metadata']),
      category_id: (p['category_id'] as string | null | undefined) ?? null,
      brand_id: (p['brand_id'] as string | null | undefined) ?? null,
      stock: displayedStock,
      is_active: Boolean(p['is_active']),
      is_featured: isFeatured,
      sku: (p['sku'] as string) || '',
      barcode: (p['barcode'] as string) || '',
      currency: (p['currency'] as 'ARS' | 'USD') || 'ARS',
      cost_price: this.toFiniteNumber(p['cost_price']),
      min_stock_alert: this.toOptionalNumber(p['min_stock_alert']),
      is_global: Boolean(p['is_global']),
      created_at: p['created_at'] as string,
      updated_at: p['updated_at'] as string,
      specifications: specs,

      // Marketing and logistics: canonical English columns first, fallback to legacy Spanish / specs
      sale_price: salePrice,
      offer_start_date: (p['offer_start_date'] ?? p['fecha_inicio_oferta']) as string,
      offer_end_date: (p['offer_end_date'] ?? p['fecha_fin_oferta']) as string,
      warranty_days: warrantyDays ?? 0,
      tax_percentage: taxPercentage ?? 21,
      weight,
      dimensions: parsedDimensions,
      seo_keywords: (p['seo_keywords'] as string) || '',
      meta_title: (p['meta_title'] as string) || undefined,
      meta_description: (p['meta_description'] as string) || undefined,
      og_image: p['og_image'] ? this.sanitizeImageUrl(p['og_image']) : undefined,
      cross_sell_products: this.normalizeTags(p['cross_sell_products'] ?? p['productos_relacionados']),

      // Attributes preserved in specifications JSONB
      reference_exchange_rate:
        this.toOptionalNumber(specs['reference_exchange_rate']) ??
        this.toOptionalNumber(p['tasa_cambio_referencia']),
      free_shipping: Boolean(specs['free_shipping'] ?? p['envio_gratis'] ?? false),
      supplier_id: (specs['supplier_id'] ?? p['proveedor_id']) as string | undefined,
      condition: (specs['condition'] ?? p['condicion'] ?? 'Nuevo') as Product['condition'],
      warranty_type: (specs['warranty_type'] ?? p['tipo_garantia'] ?? 'Sin garantía') as Product['warranty_type'],
      includes_tax: specs['includes_tax'] !== undefined
        ? Boolean(specs['includes_tax'])
        : (p['incluye_iva'] !== undefined ? Boolean(p['incluye_iva']) : true),
      tags: this.normalizeTags(rawTags),
      ml_category_id: (specs['ml_category_id'] ?? p['ml_category_id']) as string | undefined,

      variants: this.normalizeVariants(rawVariants),
      branch_stock: p['branch_stock'] as Product['branch_stock'],
      branches: p['branches'] as Product['branches']
    };
  }

  static mapToDb(p: Partial<Product>): Record<string, unknown> {
    const raw: Record<string, unknown> = { ...p };

    if (raw['image_url'] !== undefined && raw['image_url'] !== null) {
      raw['image_url'] = this.sanitizeImageUrl(raw['image_url']);
    }
    if (raw['gallery_urls'] !== undefined || raw['image_url']) {
      raw['gallery_urls'] = this.normalizeGalleryUrls(raw['image_url'], raw['gallery_urls']);
    }

    // Encapsulate UI-specific non-column fields into specifications JSONB
    raw['specifications'] = this.buildSpecifications(raw);

    // Ensure dimensions is a JSONB object if provided
    if (raw['dimensions'] && typeof raw['dimensions'] === 'object') {
      raw['dimensions'] = this.sanitizeDimensions(raw['dimensions']);
    }

    // Filter strictly against existing database columns
    const dbObj: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      if (this.VALID_DB_COLUMNS.has(key)) {
        dbObj[key] = raw[key];
      }
    }

    // Remove any computed or read-only fields that must never be sent to PostgREST
    this.stripComputedFields(dbObj);

    return dbObj;
  }

  /**
   * Safe Partial Update Mapper for Products.
   * STRICT GUARANTEE: Never coerces missing/undefined fields to null.
   * Only includes fields explicitly provided in the partial DTO.
   */
  static mapUpdateToDb(p: Partial<Product>): Record<string, unknown> {
    const raw: Record<string, unknown> = { ...p };
    const dbObj: Record<string, unknown> = {};

    if (raw['image_url'] !== undefined && raw['image_url'] !== null) {
      raw['image_url'] = this.sanitizeImageUrl(raw['image_url']);
    }
    if (raw['gallery_urls'] !== undefined) {
      raw['gallery_urls'] = this.normalizeGalleryUrls(raw['image_url'], raw['gallery_urls']);
    }

    // Handle specifications only if specifications or spec-related attributes were explicitly supplied
    const hasSpecAttribute = this.SPEC_ATTRIBUTE_FIELDS.some(field => raw[field] !== undefined);
    const hasExplicitSpecs = raw['specifications'] !== undefined;

    if (hasExplicitSpecs || hasSpecAttribute) {
      dbObj['specifications'] = this.buildSpecifications(raw);
    }

    // Handle dimensions only if explicitly provided
    if (raw['dimensions'] !== undefined) {
      dbObj['dimensions'] = this.sanitizeDimensions(raw['dimensions']);
    }

    // Filter strictly against existing database columns where value !== undefined
    for (const key of Object.keys(raw)) {
      if (key === 'specifications' || key === 'dimensions') continue;
      if (this.VALID_DB_COLUMNS.has(key) && raw[key] !== undefined) {
        dbObj[key] = raw[key];
      }
    }

    // Remove any computed or read-only fields that must never be sent to PostgREST
    this.stripComputedFields(dbObj);
    delete dbObj['id'];
    delete dbObj['tenant_id'];

    return dbObj;
  }
}
