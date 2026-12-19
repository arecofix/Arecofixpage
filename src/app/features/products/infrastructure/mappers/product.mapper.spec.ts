import { ProductMapper } from './product.mapper';
import { Product } from '../../domain/entities/product.entity';

describe('ProductMapper', () => {
  describe('mapToDb', () => {
    it('should map domain properties to canonical PostgreSQL columns without non-existent Spanish keys', () => {
      const input: Partial<Product> = {
        name: 'iPhone 15 Pro Max',
        slug: 'iphone-15-pro-max',
        price: 1500000,
        sale_price: 1350000,
        warranty_days: 365,
        tax_percentage: 21,
        weight: 0.221,
        dimensions: { length: 15.9, width: 7.6, height: 0.8 },
        seo_keywords: 'apple, iphone, pro max',
        is_featured: true,
        is_active: true,
        stock: 10,
        condition: 'Nuevo',
        warranty_type: 'Fábrica',
        free_shipping: true,
        includes_tax: true,
        tags: ['apple', 'flagship'],
        ml_category_id: 'MLA1055'
      };

      const dbPayload = ProductMapper.mapToDb(input);

      // Verify canonical English DB columns exist
      expect(dbPayload['name']).toBe('iPhone 15 Pro Max');
      expect(dbPayload['slug']).toBe('iphone-15-pro-max');
      expect(dbPayload['price']).toBe(1500000);
      expect(dbPayload['sale_price']).toBe(1350000);
      expect(dbPayload['warranty_days']).toBe(365);
      expect(dbPayload['tax_percentage']).toBe(21);
      expect(dbPayload['weight']).toBe(0.221);
      expect(dbPayload['dimensions']).toEqual({ length: 15.9, width: 7.6, height: 0.8 });
      expect(dbPayload['seo_keywords']).toBe('apple, iphone, pro max');
      expect(dbPayload['is_featured']).toBe(true);

      // Verify no invalid Spanish column names exist (Root cause prevention)
      expect(dbPayload['precio_oferta']).toBeUndefined();
      expect(dbPayload['garantia_meses']).toBeUndefined();
      expect(dbPayload['porcentaje_impuesto']).toBeUndefined();
      expect(dbPayload['peso_kg']).toBeUndefined();
      expect(dbPayload['largo_cm']).toBeUndefined();
      expect(dbPayload['ancho_cm']).toBeUndefined();
      expect(dbPayload['alto_cm']).toBeUndefined();
      expect(dbPayload['is_destacado']).toBeUndefined();
      expect(dbPayload['envio_gratis']).toBeUndefined();
      expect(dbPayload['tipo_garantia']).toBeUndefined();
      expect(dbPayload['incluye_iva']).toBeUndefined();
      expect(dbPayload['etiquetas_tags']).toBeUndefined();

      // Verify non-column fields were safely encapsulated in specifications
      const specs = dbPayload['specifications'] as Record<string, unknown>;
      expect(specs).toBeDefined();
      expect(specs['condition']).toBe('Nuevo');
      expect(specs['warranty_type']).toBe('Fábrica');
      expect(specs['free_shipping']).toBe(true);
      expect(specs['includes_tax']).toBe(true);
      expect(specs['tags']).toEqual(['apple', 'flagship']);
      expect(specs['ml_category_id']).toBe('MLA1055');
    });

    it('should strip computed fields and relation arrays that cannot be inserted into products', () => {
      const input: Partial<Product> = {
        id: 'some-uuid',
        name: 'Product With Relations',
        price: 100,
        retail_price: 120, // computed column
        search_tsv: 'tsvector', // generated always stored
        variants: [
          {
            id: 'var-1',
            product_id: 'some-uuid',
            name: 'Red',
            stock: 5,
            attributes: {},
            is_active: true,
            created_at: '',
            updated_at: '',
          },
        ],
        branch_stock: [
          {
            id: 'stock-1',
            product_id: 'some-uuid',
            branch_id: 'b-1',
            quantity: 5,
            min_stock_alert: 2,
            updated_at: '',
          },
        ],
        branches: { name: 'Main Branch' },
        convertedPrice: 100,
        category_name: 'Smartphones',
      };

      const dbPayload = ProductMapper.mapToDb(input);

      expect(dbPayload['retail_price']).toBeUndefined();
      expect(dbPayload['search_tsv']).toBeUndefined();
      expect(dbPayload['variants']).toBeUndefined();
      expect(dbPayload['branch_stock']).toBeUndefined();
      expect(dbPayload['branches']).toBeUndefined();
      expect(dbPayload['convertedPrice']).toBeUndefined();
      expect(dbPayload['category_name']).toBeUndefined();
      expect(dbPayload['name']).toBe('Product With Relations');
    });
  });

  describe('mapFromDb', () => {
    it('keeps image_url first in the full gallery and removes duplicate URLs', () => {
      const primaryImageUrl = 'https://cdn.example.com/product-main.webp';
      const additionalImageUrl = 'https://cdn.example.com/product-detail.webp';

      const product = ProductMapper.mapFromDb({
        id: 'product-images-1',
        name: 'Producto con galería',
        price: 1000,
        image_url: primaryImageUrl,
        gallery_urls: [primaryImageUrl, additionalImageUrl, additionalImageUrl],
      });

      expect(product.image_url).toBe(primaryImageUrl);
      expect(product.gallery_urls).toEqual([primaryImageUrl, additionalImageUrl]);
    });

    it('recovers the full gallery from image_url when gallery_urls is empty', () => {
      const primaryImageUrl = 'https://cdn.example.com/product-main.webp';

      const product = ProductMapper.mapFromDb({
        id: 'product-images-2',
        name: 'Producto con imagen principal',
        price: 1000,
        image_url: primaryImageUrl,
        gallery_urls: [],
      });

      expect(product.image_url).toBe(primaryImageUrl);
      expect(product.gallery_urls).toEqual([primaryImageUrl]);
    });

    it('should hydrate Product entity from DB row with canonical columns', () => {
      const dbRow: Record<string, unknown> = {
        id: 'prod-uuid-1',
        tenant_id: 'tenant-uuid-1',
        branch_id: 'branch-uuid-1',
        name: 'Display Samsung S23',
        slug: 'display-samsung-s23',
        description: 'Original AMOLED Display',
        price: 250000,
        sale_price: 220000,
        currency: 'ARS',
        stock: 8,
        cost_price: 150000,
        is_active: true,
        is_featured: true,
        is_global: false,
        warranty_days: 90,
        tax_percentage: 21,
        weight: 0.15,
        dimensions: { length: 14.6, width: 7.0, height: 0.7 },
        seo_keywords: 'samsung, display, oled',
        meta_title: 'Display Samsung S23 OLED - Calidad Original',
        meta_description: 'Repuesto original para pantalla Samsung S23. Stock disponible.',
        og_image: 'https://worker.arecofix.com.ar/public-assets/tenant/products/display.webp',
        image_url: 'https://worker.arecofix.com.ar/public-assets/tenant/products/display.webp',
        gallery_urls: ['https://worker.arecofix.com.ar/public-assets/tenant/products/display.webp'],
        specifications: {
          condition: 'Nuevo',
          warranty_type: 'Fábrica',
          includes_tax: true,
          free_shipping: true,
          tags: ['repuestos', 'samsung']
        }
      };

      const product = ProductMapper.mapFromDb(dbRow);

      expect(product.id).toBe('prod-uuid-1');
      expect(product.tenant_id).toBe('tenant-uuid-1');
      expect(product.branch_id).toBe('branch-uuid-1');
      expect(product.name).toBe('Display Samsung S23');
      expect(product.description).toBe('Original AMOLED Display');
      expect(product.meta_title).toBe('Display Samsung S23 OLED - Calidad Original');
      expect(product.meta_description).toBe('Repuesto original para pantalla Samsung S23. Stock disponible.');
      expect(product.og_image).toBe('https://worker.arecofix.com.ar/public-assets/tenant/products/display.webp');
      expect(product.price).toBe(250000);
      expect(product.sale_price).toBe(220000);
      expect(product.warranty_days).toBe(90);
      expect(product.tax_percentage).toBe(21);
      expect(product.weight).toBe(0.15);
      expect(product.dimensions).toEqual({ length: 14.6, width: 7.0, height: 0.7 });
      expect(product.is_featured).toBe(true);
      expect(product.condition).toBe('Nuevo');
      expect(product.warranty_type).toBe('Fábrica');
      expect(product.free_shipping).toBe(true);
      expect(product.includes_tax).toBe(true);
      expect(product.tags).toEqual(['repuestos', 'samsung']);
    });

    it('preserves a null branch_id for products without an assigned branch', () => {
      const product = ProductMapper.mapFromDb({
        id: 'product-without-branch',
        name: 'Producto global sin sucursal',
        price: 100,
        tenant_id: 'tenant-uuid-1',
        branch_id: null
      });

      expect(product.branch_id).toBeNull();
      expect(product.tenant_id).toBe('tenant-uuid-1');
    });

    it('should maintain backward compatibility with legacy Spanish column names if present in legacy rows', () => {
      const legacyRow: Record<string, unknown> = {
        id: 'prod-legacy-1',
        name: 'Legacy Product',
        slug: 'legacy-product',
        price: 5000,
        precio_oferta: 4500,
        garantia_meses: 60,
        porcentaje_impuesto: 10.5,
        peso_kg: 1.2,
        largo_cm: 20,
        ancho_cm: 15,
        alto_cm: 10,
        is_destacado: true,
        envio_gratis: true,
        condicion: 'Usado',
        tipo_garantia: 'Vendedor'
      };

      const product = ProductMapper.mapFromDb(legacyRow);

      expect(product.sale_price).toBe(4500);
      expect(product.warranty_days).toBe(60);
      expect(product.tax_percentage).toBe(10.5);
      expect(product.weight).toBe(1.2);
      expect(product.dimensions).toEqual({ length: 20, width: 15, height: 10 });
      expect(product.is_featured).toBe(true);
      expect(product.free_shipping).toBe(true);
      expect(product.condition).toBe('Usado');
      expect(product.warranty_type).toBe('Vendedor');
    });

    it('should return specific branch stock when branchId is provided and entry exists', () => {
      const row: Record<string, unknown> = {
        id: 'prod-branch-1',
        name: 'Repuesto Test',
        price: 1000,
        stock: 50,
        branch_stock: [
          { branch_id: 'branch-A', quantity: 7 },
          { branch_id: 'branch-B', quantity: 12 }
        ]
      };

      const product = ProductMapper.mapFromDb(row, 'branch-A');
      expect(product.stock).toBe(7);
    });

    it('should return 0 stock when branchId is provided but product only has stock in another branch', () => {
      const row: Record<string, unknown> = {
        id: 'prod-branch-2',
        name: 'Repuesto Otra Sucursal',
        price: 1000,
        stock: 19998,
        branch_stock: [
          { branch_id: 'branch-B', quantity: 19998 }
        ]
      };

      const product = ProductMapper.mapFromDb(row, 'branch-A');
      expect(product.stock).toBe(0);
    });

    it('should return 0 stock when branchId is provided for a product belonging to another branch', () => {
      const row: Record<string, unknown> = {
        id: 'prod-branch-3',
        name: 'Repuesto Local Sucursal B',
        price: 1000,
        stock: 9999,
        branch_id: 'branch-B',
        is_global: false,
        branch_stock: []
      };

      const product = ProductMapper.mapFromDb(row, 'branch-A');
      expect(product.stock).toBe(0);
    });

    it('sums branch stock when no branchId is provided and falls back to legacy stock otherwise', () => {
      const aggregated = ProductMapper.mapFromDb({
        id: 'prod-aggregate',
        name: 'Agregado',
        price: 100,
        stock: 4,
        branch_stock: [
          { branch_id: 'branch-A', quantity: 7 },
          { branch_id: 'branch-B', quantity: 5 },
        ],
      });
      expect(aggregated.stock).toBe(12);

      const legacy = ProductMapper.mapFromDb({
        id: 'prod-legacy-stock',
        name: 'Legacy',
        price: 100,
        stock: 9,
        branch_stock: [],
      });
      expect(legacy.stock).toBe(9);
    });

    it('normalizes modern product variants preserving defaults and optional fields', () => {
      const product = ProductMapper.mapFromDb({
        id: 'prod-variants',
        name: 'Con variantes',
        price: 1000,
        variants: [
          {
            id: 'var-1',
            product_id: 'prod-variants',
            tenant_id: 'tenant-1',
            name: 'Rojo',
            sku: 'SKU-R',
            barcode: 'BC-R',
            price: 0,
            stock: 3,
            attributes: { color: 'rojo' },
            is_active: false,
            image_url: 'https://cdn.example.com/rojo.webp',
          },
          {
            id: 'var-2',
            product_id: 'prod-variants',
            name: 'Azul',
            sku: null,
            barcode: null,
            price: null,
            stock: null,
            is_active: null,
          },
          null,
        ],
      });

      expect(product.variants).toHaveLength(2);
      expect(product.variants?.[0]).toMatchObject({
        id: 'var-1',
        product_id: 'prod-variants',
        tenant_id: 'tenant-1',
        name: 'Rojo',
        sku: 'SKU-R',
        barcode: 'BC-R',
        price: 0,
        stock: 3,
        attributes: { color: 'rojo' },
        is_active: false,
        image_url: 'https://cdn.example.com/rojo.webp',
      });
      expect(product.variants?.[1]).toMatchObject({
        id: 'var-2',
        name: 'Azul',
        stock: 0,
        attributes: {},
        is_active: true,
      });
      expect(product.variants?.[1].sku).toBeUndefined();
      expect(product.variants?.[1].barcode).toBeUndefined();
      expect(product.variants?.[1].price).toBeUndefined();
    });

    it('normalizes legacy variants stored with Spanish attribute names', () => {
      const product = ProductMapper.mapFromDb({
        id: 'prod-legacy-variants',
        name: 'Con variantes legacy',
        price: 1000,
        product_variants: [
          {
            id: 'legacy-1',
            product_id: 'prod-legacy-variants',
            sku_variante: 'LEG-1',
            precio_adicional: 150,
            stock_disponible: 2,
            atributos: { name: 'Pantalla', color: 'negro' },
          },
          {
            id: 'legacy-2',
            product_id: 'prod-legacy-variants',
            stock_disponible: 1,
          },
        ],
      });

      expect(product.variants).toHaveLength(2);
      expect(product.variants?.[0]).toMatchObject({
        id: 'legacy-1',
        name: 'Pantalla',
        sku: 'LEG-1',
        price: 150,
        stock: 2,
        attributes: { name: 'Pantalla', color: 'negro' },
        is_active: true,
      });
      expect(product.variants?.[1]).toMatchObject({
        id: 'legacy-2',
        name: 'Default',
        price: 0,
        stock: 1,
        attributes: {},
        is_active: true,
      });
      expect(product.variants?.[1].sku).toBeUndefined();
    });

    it('preserves explicit zero values for editable numeric fields', () => {
      const product = ProductMapper.mapFromDb({
        id: 'prod-zeros',
        name: 'Ceros',
        price: 500,
        sale_price: 0,
        min_stock_alert: 0,
        warranty_days: 0,
        tax_percentage: 0,
        weight: 0,
        cost_price: 0,
        specifications: { reference_exchange_rate: 0 },
      });

      expect(product.price).toBe(500);
      expect(product.sale_price).toBe(0);
      expect(product.min_stock_alert).toBe(0);
      expect(product.warranty_days).toBe(0);
      expect(product.tax_percentage).toBe(0);
      expect(product.weight).toBe(0);
      expect(product.cost_price).toBe(0);
      expect(product.reference_exchange_rate).toBe(0);
    });

    it('normalizes media_metadata, tags and cross_sell_products', () => {
      const product = ProductMapper.mapFromDb({
        id: 'prod-media',
        name: 'Media',
        price: 100,
        media_metadata: [
          { url: 'https://cdn.example.com/1.webp', color: 'Rojo', order: 0 },
          { url: 'https://cdn.example.com/2.webp', color: 'Azul', order: '1' },
          { url: 'https://cdn.example.com/3.webp', color: 'Verde', order: 'invalido' },
          { url: '', color: 'Ignorada' },
          null,
          'invalido',
        ],
        specifications: { tags: [' uno ', 'dos', 3, ''] },
        cross_sell_products: [' a ', 'b', null, 5, ''],
      });

      expect(product.media_metadata).toEqual([
        { url: 'https://cdn.example.com/1.webp', color: 'Rojo', order: 0 },
        { url: 'https://cdn.example.com/2.webp', color: 'Azul', order: 1 },
        { url: 'https://cdn.example.com/3.webp', color: 'Verde' },
      ]);
      expect(product.tags).toEqual(['uno', 'dos']);
      expect(product.cross_sell_products).toEqual(['a', 'b']);
    });
  });

  describe('image persistence normalization', () => {
    it('keeps the primary image in image_url and deduplicates gallery_urls on insert', () => {
      const primaryImageUrl = 'https://cdn.example.com/product-main.webp';
      const additionalImageUrl = 'https://cdn.example.com/product-detail.webp';

      const payload = ProductMapper.mapToDb({
        image_url: primaryImageUrl,
        gallery_urls: [primaryImageUrl, additionalImageUrl, additionalImageUrl],
      });

      expect(payload['image_url']).toBe(primaryImageUrl);
      expect(payload['gallery_urls']).toEqual([primaryImageUrl, additionalImageUrl]);
    });

    it('deduplicates explicitly updated gallery URLs without inventing a primary image', () => {
      const additionalImageUrl = 'https://cdn.example.com/product-detail.webp';

      const payload = ProductMapper.mapUpdateToDb({
        gallery_urls: [additionalImageUrl, additionalImageUrl],
      });

      expect(payload['image_url']).toBeUndefined();
      expect(payload['gallery_urls']).toEqual([additionalImageUrl]);
    });
  });

  describe('mapUpdateToDb - Safe Partial Updates', () => {
    it('should return a payload with ONLY the single field when DTO has one field', () => {
      const dto: Partial<Product> = { price: 299999 };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload).toEqual({ price: 299999 });
      expect(Object.keys(payload).length).toBe(1);
    });

    it('should return an empty payload when DTO is empty', () => {
      const dto: Partial<Product> = {};
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload).toEqual({});
      expect(Object.keys(payload).length).toBe(0);
    });

    it('should NOT wipe specifications if neither specifications nor spec attributes are passed', () => {
      const dto: Partial<Product> = { stock: 15 };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload).toEqual({ stock: 15 });
      expect('specifications' in payload).toBe(false);
    });

    it('should preserve explicit null when field is intentionally set to null', () => {
      const dto: Partial<Product> = {
        description: null as unknown as string,
        category_id: null as unknown as string
      };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload['description']).toBeNull();
      expect(payload['category_id']).toBeNull();
      expect(Object.keys(payload).length).toBe(2);
    });

    it('should NOT include undefined fields in payload', () => {
      const dto: Partial<Product> = {
        name: 'Updated Name',
        price: undefined,
        description: undefined,
        stock: undefined
      };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload).toEqual({ name: 'Updated Name' });
      expect('price' in payload).toBe(false);
      expect('description' in payload).toBe(false);
      expect('stock' in payload).toBe(false);
    });

    it('should include all provided fields when DTO contains multiple attributes', () => {
      const dto: Partial<Product> = {
        name: 'Nuevo Repuesto',
        price: 50000,
        cost_price: 30000,
        sku: 'REP-001',
        is_active: true
      };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload['name']).toBe('Nuevo Repuesto');
      expect(payload['price']).toBe(50000);
      expect(payload['cost_price']).toBe(30000);
      expect(payload['sku']).toBe('REP-001');
      expect(payload['is_active']).toBe(true);
    });

    it('should strip primary keys and computed fields from update payload', () => {
      const dto: Partial<Product> = {
        id: 'prod-123',
        tenant_id: 'tenant-456',
        name: 'Clean Name',
        retail_price: 60000 as unknown as number
      };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload['name']).toBe('Clean Name');
      expect('id' in payload).toBe(false);
      expect('tenant_id' in payload).toBe(false);
      expect('retail_price' in payload).toBe(false);
    });

    it('preserves explicit null values for nullable fields on update', () => {
      const dto: Partial<Product> = {
        sale_price: null,
        min_stock_alert: null as unknown as number,
        sku: null,
        barcode: null,
        branch_id: null,
        image_url: null,
        meta_title: null,
        weight: null,
      };
      const payload = ProductMapper.mapUpdateToDb(dto);

      expect(payload).toEqual({
        sale_price: null,
        min_stock_alert: null,
        sku: null,
        barcode: null,
        branch_id: null,
        image_url: null,
        meta_title: null,
        weight: null,
      });
    });

    it('preserves explicit zero values on update', () => {
      const payload = ProductMapper.mapUpdateToDb({
        sale_price: 0,
        min_stock_alert: 0,
        cost_price: 0,
        stock: 0,
        tax_percentage: 0,
        warranty_days: 0,
        weight: 0,
      } as Partial<Product>);

      expect(payload).toEqual({
        sale_price: 0,
        min_stock_alert: 0,
        cost_price: 0,
        stock: 0,
        tax_percentage: 0,
        warranty_days: 0,
        weight: 0,
      });
    });

    it('encapsulates spec attributes and updates image/gallery in updates', () => {
      const primaryImageUrl = 'https://cdn.example.com/main.webp';
      const additionalImageUrl = 'https://cdn.example.com/detail.webp';
      const payload = ProductMapper.mapUpdateToDb({
        image_url: primaryImageUrl,
        gallery_urls: [primaryImageUrl, additionalImageUrl, additionalImageUrl],
        reference_exchange_rate: 999,
        free_shipping: false,
        condition: 'Usado',
        tags: ['uno', 'dos'],
        ml_category_id: 'MLA1055',
      });

      expect(payload['image_url']).toBe(primaryImageUrl);
      expect(payload['gallery_urls']).toEqual([primaryImageUrl, additionalImageUrl]);
      expect(payload['specifications']).toEqual({
        reference_exchange_rate: 999,
        free_shipping: false,
        condition: 'Usado',
        tags: ['uno', 'dos'],
        ml_category_id: 'MLA1055',
      });
      expect('reference_exchange_rate' in payload).toBe(false);
      expect('free_shipping' in payload).toBe(false);
    });

    it('preserves zero values and numeric fields in mapToDb without dropping columns', () => {
      const payload = ProductMapper.mapToDb({
        name: 'Ceros',
        price: 100,
        sale_price: 0,
        min_stock_alert: 0,
        warranty_days: 0,
        tax_percentage: 0,
        weight: 0,
        cost_price: 0,
        model_id: 'model-1',
        cross_sell_products: ['prod-2'],
        has_variants: true,
        variant_options: [{ name: 'Color', values: ['Rojo'] }],
      } as unknown as Partial<Product>);

      expect(payload['sale_price']).toBe(0);
      expect(payload['min_stock_alert']).toBe(0);
      expect(payload['warranty_days']).toBe(0);
      expect(payload['tax_percentage']).toBe(0);
      expect(payload['weight']).toBe(0);
      expect(payload['cost_price']).toBe(0);
      expect(payload['has_variants']).toBe(true);
      expect(payload['variant_options']).toEqual([{ name: 'Color', values: ['Rojo'] }]);
      expect(payload['model_id']).toBe('model-1');
      expect(payload['cross_sell_products']).toEqual(['prod-2']);
    });
  });
});

// ---------------------------------------------------------------------------
// REGRESSION suite — added as part of stock-bug fix (RC-3)
// ---------------------------------------------------------------------------
describe('ProductMapper.mapFromDb - stock resolution regression', () => {
  it('REGRESSION: resolves stock from branch_stock when legacy products.stock=0 and branchId provided', () => {
    const BRANCH_ID = 'branch-abc';
    const dbRow: Record<string, unknown> = {
      id: 'product-001',
      name: 'Modulo Samsung A54',
      price: 12000,
      stock: 0, // legacy aggregate column — always 0 for multi-branch products
      branch_stock: [
        { branch_id: BRANCH_ID, quantity: 7 },
        { branch_id: 'other-branch', quantity: 2 },
      ],
    };

    const product = ProductMapper.mapFromDb(dbRow, { branchId: BRANCH_ID });

    // Must read branch_stock quantity (7), NOT legacy stock (0)
    expect(product.stock).toBe(7);
  });
});
