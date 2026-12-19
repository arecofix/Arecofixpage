/**
 * Product Helper for Cypress E2E Tests
 */

const CENTRAL_BRANCH_ID = 'de967f68-7b15-44c0-bc98-952ccf06e1e5';
const FALLBACK_BRANCH_ID = '00000000-0000-0000-0000-000000000000';
const DEFAULT_TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';

export interface MockVariant {
  id: string;
  product_id: string;
  tenant_id?: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  price?: number | null;
  stock: number;
  attributes?: Record<string, unknown>;
  is_active?: boolean;
  image_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MockProduct {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  price: number;
  sale_price?: number | null;
  cost?: number;
  cost_price?: number;
  stock: number;
  min_stock_alert?: number;
  sku?: string;
  barcode?: string | null;
  category_id?: string;
  category_name?: string;
  brand_id?: string | null;
  supplier_id?: string;
  image_url?: string | null;
  gallery_urls?: string[];
  media_metadata?: Array<{ url: string; color?: string; order?: number }>;
  specifications?: Record<string, unknown>;
  variants?: MockVariant[];
  is_active: boolean;
  is_featured?: boolean;
  is_global?: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  tenant_id?: string;
  branch_id?: string | null;
  item_type?: string;
  currency?: string;
  vat_rate?: number;
  model_id?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  og_image?: string | null;
  seo_keywords?: string | null;
  cross_sell_products?: string[];
  offer_start_date?: string | null;
  offer_end_date?: string | null;
  warranty_days?: number;
  tax_percentage?: number;
  weight?: number | null;
  dimensions?: { length: number; width: number; height: number } | null;
  total_units_sold?: number;
}

export function setupProductMocks(initialProducts?: MockProduct[]) {
  const products: MockProduct[] = initialProducts || [
    {
      id: 'prod-001',
      name: 'Módulo Pantalla iPhone 13 OLED',
      slug: 'modulo-pantalla-iphone-13-oled',
      description: 'Pantalla OLED de alta definición para iPhone 13',
      price: 149000,
      sale_price: null,
      cost: 95000,
      cost_price: 95000,
      stock: 15,
      min_stock_alert: 5,
      sku: 'MOD-IP13-OLED',
      barcode: '7790001000011',
      category_id: 'cat-001',
      category_name: 'Repuestos',
      brand_id: 'brand-001',
      supplier_id: 'sup-001',
      is_active: true,
      is_featured: false,
      is_global: false,
      created_at: '2026-10-10T12:00:00.000Z',
      updated_at: '2026-10-10T12:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID,
      branch_id: 'branch-1'
    },
    {
      id: 'prod-002',
      name: 'Batería Original iPhone 12',
      slug: 'bateria-original-iphone-12',
      description: 'Batería de repuesto alta calidad 2815mAh',
      price: 55000,
      sale_price: null,
      cost: 32000,
      cost_price: 32000,
      stock: 3,
      min_stock_alert: 5,
      sku: 'BAT-IP12-ORIG',
      barcode: '7790001000028',
      category_id: 'cat-001',
      category_name: 'Repuestos',
      brand_id: 'brand-001',
      supplier_id: 'sup-001',
      is_active: true,
      is_featured: false,
      is_global: false,
      created_at: '2026-10-12T10:00:00.000Z',
      updated_at: '2026-10-12T10:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID,
      branch_id: 'branch-1'
    },
    {
      id: 'prod-003',
      name: 'Cable Lightning 1m Original',
      slug: 'cable-lightning-1m-original',
      description: 'Cable USB a Lightning 1 metro de largo',
      price: 18000,
      sale_price: null,
      cost: 9000,
      cost_price: 9000,
      stock: 0,
      min_stock_alert: 10,
      sku: 'CAB-LGT-1M',
      barcode: '7790001000035',
      category_id: 'cat-002',
      category_name: 'Accesorios',
      brand_id: 'brand-002',
      supplier_id: 'sup-002',
      is_active: true,
      is_featured: false,
      is_global: false,
      created_at: '2026-10-14T15:00:00.000Z',
      updated_at: '2026-10-14T15:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID,
      branch_id: 'branch-1'
    }
  ];

  const variants: MockVariant[] = products.flatMap((product) =>
    (product.variants ?? []).map((variant) => ({
      ...variant,
      product_id: variant.product_id || product.id,
      tenant_id: variant.tenant_id || DEFAULT_TENANT_ID,
      attributes: variant.attributes ?? {},
      is_active: variant.is_active !== false
    }))
  );

  const categories = [
    { id: 'cat-001', name: 'Repuestos', slug: 'repuestos', tenant_id: DEFAULT_TENANT_ID, is_active: true },
    { id: 'cat-002', name: 'Accesorios', slug: 'accesorios', tenant_id: DEFAULT_TENANT_ID, is_active: true }
  ];

  const brands = [
    { id: 'brand-001', name: 'Apple', slug: 'apple', tenant_id: DEFAULT_TENANT_ID, is_active: true },
    { id: 'brand-002', name: 'Samsung', slug: 'samsung', tenant_id: DEFAULT_TENANT_ID, is_active: true }
  ];

  const suppliers = [
    { id: 'sup-001', name: 'Distribuidora Tech SA', tenant_id: DEFAULT_TENANT_ID, is_active: true },
    { id: 'sup-002', name: 'Accesorios Global SRL', tenant_id: DEFAULT_TENANT_ID, is_active: true }
  ];

  const stockHistories = [
    {
      id: 'sh-001',
      product_id: 'prod-001',
      delta: 15,
      previous_stock: 0,
      new_stock: 15,
      reason: 'manual_adjustment',
      created_at: '2026-10-10T12:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID
    },
    {
      id: 'sh-002',
      product_id: 'prod-002',
      delta: -2,
      previous_stock: 5,
      new_stock: 3,
      reason: 'sale',
      created_at: '2026-10-15T09:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID
    }
  ];

  const parseBody = (body: unknown): unknown => {
    if (typeof body !== 'string') return body;
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  };

  const queryParam = (url: string, key: string): string | null => {
    const match = url.match(new RegExp(`(?:^|[?&])${key}=eq\\.([^&]+)`));
    return match ? decodeURIComponent(match[1]) : null;
  };

  const productApiShape = (product: MockProduct, includeStockRelations: boolean): Record<string, unknown> => {
    const base: Record<string, unknown> = {
      ...product,
      is_global: product.is_global ?? (product.branch_id ?? null) === null,
      variants: variants.filter((variant) => variant.product_id === product.id)
    };
    if (includeStockRelations) {
      base['branch_stock'] = [
        {
          branch_id: product.branch_id ?? CENTRAL_BRANCH_ID,
          quantity: Number(product.stock) || 0,
          min_stock_alert: product.min_stock_alert ?? 5
        }
      ];
    }
    return base;
  };

  const wantsSingleObject = (req: { headers: Record<string, unknown> }): boolean =>
    String(req.headers['accept'] ?? '').includes('application/vnd.pgrst.object');

  // Intercept Categories
  cy.intercept('GET', '**/rest/v1/categories*', (req) => {
    req.reply({
      statusCode: 200,
      headers: {
        'content-range': `0-${Math.max(0, categories.length - 1)}/${categories.length}`
      },
      body: categories
    });
  }).as('getCategories');

  // Intercept Brands
  cy.intercept('GET', '**/rest/v1/brands*', (req) => {
    req.reply({
      statusCode: 200,
      headers: {
        'content-range': `0-${Math.max(0, brands.length - 1)}/${brands.length}`
      },
      body: brands
    });
  }).as('getBrands');

  // Intercept Suppliers
  cy.intercept('GET', '**/rest/v1/suppliers*', (req) => {
    req.reply({
      statusCode: 200,
      headers: {
        'content-range': `0-${Math.max(0, suppliers.length - 1)}/${suppliers.length}`
      },
      body: suppliers
    });
  }).as('getSuppliers');

  // Intercept Products GET
  cy.intercept('GET', '**/rest/v1/products*', (req) => {
    const url = req.url;
    const prodId = queryParam(url, 'id');
    const slug = queryParam(url, 'slug');

    if (prodId) {
      const found = products.find((p) => p.id === prodId);
      if (wantsSingleObject(req)) {
        req.reply({
          statusCode: found ? 200 : 406,
          headers: { 'content-range': found ? '0-0/1' : '*/0' },
          body: found ? productApiShape(found, true) : null
        });
        return;
      }
      req.reply({
        statusCode: 200,
        headers: {
          'content-range': found ? '0-0/1' : '*/0'
        },
        body: found ? [productApiShape(found, true)] : []
      });
      return;
    }

    let result = [...products];

    if (slug) {
      result = result.filter((p) => p.slug === slug);
    }

    if (url.includes('is_active=eq.true')) {
      result = result.filter((p) => p.is_active === true);
    } else if (url.includes('is_active=eq.false')) {
      result = result.filter((p) => p.is_active === false);
    }

    if (url.includes('deleted_at=is.null')) {
      result = result.filter((p) => !p.deleted_at);
    }

    if (url.includes('name=ilike.')) {
      const searchMatch = url.match(/name=ilike\.\*([^&*]+)\*/);
      if (searchMatch && searchMatch[1]) {
        const query = decodeURIComponent(searchMatch[1]).toLowerCase();
        result = result.filter((p) => p.name.toLowerCase().includes(query));
      }
    }

    const categoryId = queryParam(url, 'category_id');
    if (categoryId) {
      result = result.filter((p) => p.category_id === categoryId);
    }

    const brandId = queryParam(url, 'brand_id');
    if (brandId) {
      result = result.filter((p) => p.brand_id === brandId);
    }

    const searchTsvMatch = url.match(/search_tsv=fts[^.]*\.([^&]+)/i);
    if (searchTsvMatch && searchTsvMatch[1]) {
      const rawTerm = decodeURIComponent(searchTsvMatch[1])
        .replace(/\$/g, '')
        .replace(/['":*]/g, ' ')
        .replace(/\(|\)/g, ' ');
      const terms = rawTerm.split(/\s+/).filter((part) => part.length > 0);
      if (terms.length > 0) {
        result = result.filter((p) => {
          const lowered = p.name.toLowerCase();
          return terms.every((term) => lowered.includes(term.toLowerCase()));
        });
      }
    }

    req.reply({
      statusCode: 200,
      headers: {
        'content-range': result.length > 0
          ? `0-${result.length - 1}/${result.length}`
          : '*/0'
      },
      body: result.map((product) => productApiShape(product, false))
    });
  }).as('getProducts');

  // Intercept Products POST (Create)
  cy.intercept('POST', '**/rest/v1/products*', (req) => {
    const parsed = parseBody(req.body);
    if (typeof parsed === 'string') {
      try {
        req.body = JSON.parse(parsed);
      } catch {
        // keep raw body
      }
    }
    const payload = Array.isArray(parsed) ? parsed[0] : parsed;
    const bodyObj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const newProd: MockProduct = {
      id: `prod-${Date.now()}`,
      ...(bodyObj as unknown as MockProduct),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    products.unshift(newProd);
    req.reply({
      statusCode: 201,
      body: newProd
    });
  }).as('createProduct');

  // Intercept Products PATCH (Update)
  cy.intercept('PATCH', '**/rest/v1/products*', (req) => {
    const parsed = parseBody(req.body);
    if (typeof parsed === 'string') {
      try {
        req.body = JSON.parse(parsed);
      } catch {
        // keep raw body
      }
    }
    const url = req.url;
    const prodId = queryParam(url, 'id');
    const idx = products.findIndex((p) => p.id === prodId);
    const patch = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    if (idx >= 0) {
      products[idx] = { ...products[idx], ...(patch as unknown as MockProduct), updated_at: new Date().toISOString() };
      req.reply({ statusCode: 200, body: products[idx] });
    } else {
      req.reply({ statusCode: 200, body: patch });
    }
  }).as('updateProduct');

  // Intercept product_variants
  cy.intercept('GET', '**/rest/v1/product_variants*', (req) => {
    const url = req.url;
    const productId = queryParam(url, 'product_id');
    const variantId = queryParam(url, 'id');
    let result = [...variants];
    if (productId) {
      result = result.filter((variant) => variant.product_id === productId);
    }
    if (variantId) {
      result = result.filter((variant) => variant.id === variantId);
    }
    req.reply({
      statusCode: 200,
      headers: {
        'content-range': result.length > 0 ? `0-${result.length - 1}/${result.length}` : '*/0'
      },
      body: result
    });
  }).as('getProductVariants');

  cy.intercept('POST', '**/rest/v1/product_variants*', (req) => {
    const parsed = parseBody(req.body);
    const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Array<Record<string, unknown>>;
    const saved: MockVariant[] = rows.filter((row) => row && typeof row === 'object').map((row) => {
      const id = typeof row['id'] === 'string' && row['id'].length > 0
        ? row['id']
        : `var-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const record: MockVariant = {
        id,
        product_id: String(row['product_id'] ?? ''),
        tenant_id: typeof row['tenant_id'] === 'string' ? row['tenant_id'] : DEFAULT_TENANT_ID,
        name: String(row['name'] ?? ''),
        sku: row['sku'] as string | null | undefined,
        barcode: row['barcode'] as string | null | undefined,
        price: row['price'] as number | null | undefined,
        stock: Number(row['stock'] ?? 0) || 0,
        attributes: (row['attributes'] as Record<string, unknown> | undefined) ?? {},
        is_active: row['is_active'] !== false,
        image_url: row['image_url'] as string | null | undefined,
        created_at: typeof row['created_at'] === 'string' ? row['created_at'] : new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      const existingIdx = variants.findIndex((variant) => variant.id === id);
      if (existingIdx >= 0) {
        variants[existingIdx] = { ...variants[existingIdx], ...record };
        return variants[existingIdx];
      }
      variants.push(record);
      return record;
    });
    req.reply({
      statusCode: 201,
      body: saved
    });
  }).as('postProductVariants');

  cy.intercept('PATCH', '**/rest/v1/product_variants*', (req) => {
    const parsed = parseBody(req.body);
    const patch = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    const variantId = queryParam(req.url, 'id');
    const idx = variants.findIndex((variant) => variant.id === variantId);
    if (idx >= 0) {
      variants[idx] = { ...variants[idx], ...(patch as unknown as MockVariant), updated_at: new Date().toISOString() };
      req.reply({ statusCode: 200, body: variants[idx] });
    } else {
      req.reply({ statusCode: 200, body: patch });
    }
  }).as('patchProductVariants');

  cy.intercept('DELETE', '**/rest/v1/product_variants*', (req) => {
    const match = req.url.match(/id=in\.\(([^)]+)\)/);
    if (match && match[1]) {
      const ids = match[1].split(',').map((id) => decodeURIComponent(id.trim()).replace(/^"|"$/g, ''));
      for (const id of ids) {
        const idx = variants.findIndex((variant) => variant.id === id);
        if (idx >= 0) variants.splice(idx, 1);
      }
    } else {
      const variantId = queryParam(req.url, 'id');
      if (variantId) {
        const idx = variants.findIndex((variant) => variant.id === variantId);
        if (idx >= 0) variants.splice(idx, 1);
      }
    }
    req.reply({ statusCode: 204, body: {} });
  }).as('deleteProductVariants');

  // Intercept product_stock_per_branch
  cy.intercept('GET', '**/rest/v1/product_stock_per_branch*', (req) => {
    req.reply({
      statusCode: 200,
      headers: { 'content-range': '0-0/1' },
      body: [{ id: 'pspb-1', product_id: 'prod-001', branch_id: 'branch-1', quantity: 15, min_stock_alert: 5 }]
    });
  }).as('getProductStockPerBranch');

  cy.intercept('POST', '**/rest/v1/product_stock_per_branch*', (req) => {
    const parsed = parseBody(req.body);
    if (typeof parsed === 'string') {
      try {
        req.body = JSON.parse(parsed);
      } catch {
        // keep raw body
      }
    }
    req.reply({
      statusCode: 201,
      body: { id: `pspb-${Date.now()}`, ...((parsed && typeof parsed === 'object') ? parsed : {}) }
    });
  }).as('postProductStockPerBranch');

  cy.intercept('PATCH', '**/rest/v1/product_stock_per_branch*', (req) => {
    const parsed = parseBody(req.body);
    if (typeof parsed === 'string') {
      try {
        req.body = JSON.parse(parsed);
      } catch {
        // keep raw body
      }
    }
    req.reply({
      statusCode: 200,
      body: { id: 'pspb-1', ...((parsed && typeof parsed === 'object') ? parsed : {}) }
    });
  }).as('patchProductStockPerBranch');

  // Public stock RPC used by the storefront (get_public_stock_batch)
  cy.intercept('POST', '**/rest/v1/rpc/get_public_stock_batch*', (req) => {
    const parsed = parseBody(req.body);
    const body = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    const productIds = Array.isArray(body['p_product_ids'])
      ? body['p_product_ids'].map((id) => String(id))
      : [];
    const branchId = typeof body['p_branch_id'] === 'string' ? body['p_branch_id'] : null;
    const rows = productIds.map((productId) => {
      const product = products.find((p) => p.id === productId);
      const quantity = product && product.is_active !== false
        ? Math.max(0, Number(product.stock) || 0)
        : 0;
      return {
        product_id: productId,
        branch_id: branchId,
        total_quantity: quantity,
        in_stock: quantity > 0
      };
    });
    req.reply({
      statusCode: 200,
      body: rows
    });
  }).as('getPublicStockBatch');

  // Intercept Products DELETE
  cy.intercept('DELETE', '**/rest/v1/products*', (req) => {
    const url = req.url;
    const prodId = queryParam(url, 'id');
    const idx = products.findIndex((p) => p.id === prodId);
    if (idx >= 0) {
      products.splice(idx, 1);
    }
    req.reply({ statusCode: 204, body: {} });
  }).as('deleteProduct');

  // Intercept Stock History
  cy.intercept('GET', '**/rest/v1/stock_history*', (req) => {
    req.reply({
      statusCode: 200,
      headers: {
        'content-range': `0-${Math.max(0, stockHistories.length - 1)}/${stockHistories.length}`
      },
      body: stockHistories
    });
  }).as('getStockHistory');

  cy.intercept('POST', '**/rest/v1/stock_history*', (req) => {
    const parsed = parseBody(req.body);
    const record = {
      id: `sh-${Date.now()}`,
      ...((parsed && typeof parsed === 'object') ? parsed : {}),
      created_at: new Date().toISOString()
    };
    stockHistories.unshift(record);
    req.reply({ statusCode: 201, body: record });
  }).as('createStockHistory');

  return { products, categories, brands, suppliers, stockHistories, variants, CENTRAL_BRANCH_ID, FALLBACK_BRANCH_ID };
}
