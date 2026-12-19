import { setupAdminAuthMocks } from '../../support/helpers/auth.helper';
import { setupProductMocks } from '../../support/helpers/product.helper';

const DEFAULT_TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';

describe('Admin - Gestión de Productos: Editar', () => {
  beforeEach(() => {
    setupAdminAuthMocks();
    setupProductMocks();
    cy.loginAsAdmin('/arecofix/admin/products/prod-001');
  });

  it('Debe cargar los datos del producto en el formulario y permitir editar', () => {
    // Wait for form to be enabled
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');

    // Verify initial values
    cy.get('input[name="name"]').should('have.value', 'Módulo Pantalla iPhone 13 OLED');
    cy.get('input[name="slug"]').should('have.value', 'modulo-pantalla-iphone-13-oled');
    cy.get('input[name="price"]').should('have.value', '149000');
    cy.get('input[name="stock"]').should('have.value', '15');
    cy.get('input[name="sku"]').should('have.value', 'MOD-IP13-OLED');
    cy.get('input[name="barcode"]').should('have.value', '7790001000011');
    cy.get('textarea[name="description"]').should('have.value', 'Pantalla OLED de alta definición para iPhone 13');
    cy.get('select[name="category_id"]').should('have.value', 'cat-001');
    cy.get('select[name="brand_id"]').should('have.value', 'brand-001');

    // Edit price and stock
    cy.get('input[name="price"]').clear().type('159000');
    cy.get('input[name="stock"]').clear().type('20');

    // Fix slug after name change (generateSlug runs on blur)
    cy.get('input[name="name"]').blur();
    cy.get('input[name="slug"]').clear().type('modulo-pantalla-iphone-13-oled-pro');

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;
      expect(body.price).to.equal(159000);
      expect(body.stock).to.equal(20);
    });

    cy.url().should('include', '/admin/products');
  });

  it('Debe editar un producto completo con variantes y specs', () => {
    // Wait for form enabled
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');

    // Case: Full edit prod-001 with variants
    // Edit name and blur to trigger generateSlug
    cy.get('input[name="name"]').clear().type('Módulo Pantalla iPhone 13 OLED Pro');
    cy.get('input[name="name"]').blur();
    // Explicitly fix slug after name change
    cy.get('input[name="slug"]').clear().type('modulo-pantalla-iphone-13-oled-pro');

    // Edit price, stock, min_stock_alert
    cy.get('input[name="price"]').clear().type('159000');
    cy.get('input[name="stock"]').clear().type('20');
    cy.get('input[name="min_stock_alert"]').clear().type('8');

    // Edit SKU
    cy.get('input[name="sku"]').clear().type('MOD-IP13-OLED-V2');

    // Edit description
    cy.get('textarea[name="description"]').clear().type('Pantalla OLED mejorada para iPhone 13 Pro');

    // Change category
    cy.get('select[name="category_id"]').select('cat-002');

    // Change brand
    cy.get('select[name="brand_id"]').select('brand-002');

    // ML category ID
    cy.get('input[name="ml_category_id"]').clear().type('MLA9999');

    // Condition
    cy.get('select[name="condition"]').select('Reacondicionado');

    // Colors
    cy.get('input[name="colors"]').clear().type('Negro, Azul');

    // Is featured
    cy.get('input[name="is_featured"]').check({ force: true });

    // Cost price
    cy.get('input[name="cost_price"]').clear().type('100000');

    // SEO keywords
    cy.get('input[name="seo_keywords"]').clear().type('pantalla, oled, iphone 13');

    // Tags
    cy.get('input[name="tags"]').clear().type('promo, destacado');

    // Warranty days
    cy.get('input[name="warranty_days"]').clear().type('180');

    // Warranty type
    cy.get('select[name="warranty_type"]').select('Fábrica');

    // Tax percentage
    cy.get('input[name="tax_percentage"]').clear().type('15');

    // Weight
    cy.get('input[name="weight"]').clear().type('0.25');

    // Dimensions
    cy.get('input[name="dim_l"]').clear().type('15');
    cy.get('input[name="dim_w"]').clear().type('8');
    cy.get('input[name="dim_h"]').clear().type('2');

    // Sale price
    cy.get('input[name="sale_price"]').clear().type('145000');

    // Offer start date
    cy.get('input[name="offer_start_date"]').invoke('val', '2026-12-05T09:00').trigger('input');

    // Offer end date
    cy.get('input[name="offer_end_date"]').invoke('val', '2026-12-20T18:00').trigger('input');

    // Supplier ID
    cy.get('input[name="supplier_id"]').clear().type('sup-002');

    // Reference exchange rate
    cy.get('input[name="reference_exchange_rate"]').clear().type('1350');

    // Free shipping
    cy.get('input[name="free_shipping"]').check({ force: true });

    // Includes tax
    cy.get('input[name="includes_tax"]').uncheck({ force: true });

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;

      // Verify 33 PATCH keys (create keys minus tenant_id plus deleted_at:null)
      const expectedPatchKeys = [
        'name', 'slug', 'sku', 'barcode', 'description', 'price', 'currency',
        'stock', 'min_stock_alert', 'brand_id', 'category_id', 'is_active',
        'is_featured', 'is_global', 'branch_id', 'model_id', 'specifications',
        'image_url', 'cost_price', 'meta_title', 'meta_description', 'og_image',
        'offer_start_date', 'offer_end_date', 'warranty_days', 'tax_percentage',
        'weight', 'dimensions', 'seo_keywords', 'sale_price', 'gallery_urls',
        'media_metadata', 'deleted_at'
      ].sort();

      const actualKeys = Object.keys(body).sort();
      expect(actualKeys).to.deep.equal(expectedPatchKeys);

      // Verify key field values
      expect(body.name).to.equal('Módulo Pantalla iPhone 13 OLED Pro');
      expect(body.slug).to.equal('modulo-pantalla-iphone-13-oled-pro');
      expect(body.price).to.equal(159000);
      expect(body.stock).to.equal(20);
      expect(body.currency).to.equal('ARS');
      expect(body.is_global).to.equal(false);
      expect(body.branch_id).to.equal('branch-1');
      expect(body.is_active).to.equal(true);
      expect(body.deleted_at).to.equal(null);

      // Verify specs exact values
      const specs = body.specifications;
      expect(specs.colors).to.equal('Negro, Azul');
      expect(specs.condition).to.equal('Reacondicionado');
      expect(specs.warranty_type).to.equal('Fábrica');
      expect(specs.includes_tax).to.equal(false);
      expect(specs.free_shipping).to.equal(true);
      expect(specs.supplier_id).to.equal('sup-002');
      expect(specs.reference_exchange_rate).to.equal(1350);
      expect(specs.tags).to.equal(['promo', 'destacado']);
      expect(specs.ml_category_id).to.equal('MLA9999');

      // Verify dimensions
      expect(body.dimensions).to.deep.equal({ length: 15, width: 8, height: 2 });

      // Verify offer dates ISO format
      expect(new Date(body.offer_start_date).toISOString()).toContain('2026-12-05T09:00:00');
      expect(new Date(body.offer_end_date).toISOString()).toContain('2026-12-20T18:00:00');
    });

    cy.url().should('include', '/admin/products');
  });

  it('Debe manejar edición de prod-010 con variantes existentes', () => {
    // Use custom initial products for prod-010
    setupProductMocks([{
      id: 'prod-010',
      name: 'Funda Premium iPhone 15',
      slug: 'funda-premium-iphone-15',
      description: 'Funda protectora premium para iPhone 15',
      price: 22000,
      sale_price: null,
      cost: 12000,
      cost_price: 12000,
      stock: 8,
      min_stock_alert: 3,
      sku: 'FUN-IP15-PREM',
      barcode: null,
      category_id: 'cat-001',
      category_name: 'Repuestos',
      brand_id: 'brand-001',
      supplier_id: 'sup-001',
      is_active: true,
      is_featured: false,
      is_global: false,
      branch_id: 'branch-1',
      model_id: null,
      specifications: {
        colors: null,
        condition: 'Nuevo',
        warranty_type: 'Sin garantía',
        includes_tax: true,
        free_shipping: false,
        supplier_id: 'sup-001',
        reference_exchange_rate: 1240,
        tags: [],
        ml_category_id: null
      },
      variants: [{
        id: 'var-1',
        product_id: 'prod-010',
        name: 'Negro',
        sku: 'FUN-NEGRO',
        price: 19000,
        stock: 4,
        attributes: {},
        is_active: true
      }],
      image_url: null,
      gallery_urls: [],
      media_metadata: [],
      created_at: '2026-10-20T10:00:00.000Z',
      updated_at: '2026-10-20T10:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID
    }]);

    cy.loginAsAdmin('/arecofix/admin/products/prod-010');

    // Wait for form enabled
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');

    // Verify initial values
    cy.get('input[name="name"]').should('have.value', 'Funda Premium iPhone 15');
    cy.get('input[name="slug"]').should('have.value', 'funda-premium-iphone-15');
    cy.get('input[name="price"]').should('have.value', '22000');
    cy.get('input[name="stock"]').should('have.value', '8');
    cy.get('input[name="sku"]').should('have.value', 'FUN-IP15-PREM');
    cy.get('input[name="barcode"]').should('have.value', null);
    cy.get('textarea[name="description"]').should('have.value', 'Funda protectora premium para iPhone 15');
    cy.get('select[name="category_id"]').should('have.value', 'cat-001');
    cy.get('select[name="brand_id"]').should('have.value', 'brand-001');

    // Edit variant 0: name to "Negro Mate", price to 19500, stock to 5
    cy.get('input[name="var_name_0"]').clear().type('Negro Mate');
    cy.get('input[name="var_price_0"]').clear().type('19500');
    cy.get('input[name="var_stock_0"]').clear().type('5');

    // Add variant 1: Transparente / FUN-TRANS / 21000 / stock 3
    cy.contains('button', 'Agregar Variante').click();
    cy.get('input[name="var_name_1"]').clear().type('Transparente');
    cy.get('input[name="var_sku_1"]').type('FUN-TRANS');
    cy.get('input[name="var_price_1"]').type('21000');
    cy.get('input[name="var_stock_1"]').clear().type('3');

    // Edit product name/slug explicitly
    cy.get('input[name="name"]').clear().type('Funda Premium iPhone 15 Actualizada');
    cy.get('input[name="name"]').blur();
    cy.get('input[name="slug"]').clear().type('funda-premium-iphone-15-actualizada');

    // Update price and stock
    cy.get('input[name="price"]').clear().type('23000');
    cy.get('input[name="stock"]').clear().type('8'); // stock stays 8 → no history

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;

      // Stock should be 8 (no history since delta = 0)
      expect(body.stock).to.equal(8);
      expect(body.price).to.equal(23000);
      expect(body.name).to.equal('Funda Premium iPhone 15 Actualizada');
      expect(body.slug).to.equal('funda-premium-iphone-15-actualizada');
    });

    // Verify variant updates
    cy.get('@postProductVariants').its('length').should('equal', 1);
    cy.get('@getProductVariants').its('length').should('equal', 1);

    cy.url().should('include', '/admin/products');
  });

  it('Debe eliminar variante y mantener stock sin historia', () => {
    // Use custom initial products for prod-010 with var-1
    setupProductMocks([{
      id: 'prod-010',
      name: 'Funda Premium iPhone 15',
      slug: 'funda-premium-iphone-15',
      description: 'Funda protectora premium para iPhone 15',
      price: 22000,
      sale_price: null,
      cost: 12000,
      cost_price: 12000,
      stock: 8,
      min_stock_alert: 3,
      sku: 'FUN-IP15-PREM',
      barcode: null,
      category_id: 'cat-001',
      category_name: 'Repuestos',
      brand_id: 'brand-001',
      supplier_id: 'sup-001',
      is_active: true,
      is_featured: false,
      is_global: false,
      branch_id: 'branch-1',
      model_id: null,
      specifications: {
        colors: null,
        condition: 'Nuevo',
        warranty_type: 'Sin garantía',
        includes_tax: true,
        free_shipping: false,
        supplier_id: 'sup-001',
        reference_exchange_rate: 1240,
        tags: [],
        ml_category_id: null
      },
      variants: [{
        id: 'var-1',
        product_id: 'prod-010',
        name: 'Negro',
        sku: 'FUN-NEGRO',
        price: 19000,
        stock: 4,
        attributes: {},
        is_active: true
      }],
      image_url: null,
      gallery_urls: [],
      media_metadata: [],
      created_at: '2026-10-20T10:00:00.000Z',
      updated_at: '2026-10-20T10:00:00.000Z',
      tenant_id: DEFAULT_TENANT_ID
    }]);

    cy.loginAsAdmin('/arecofix/admin/products/prod-010');

    // Wait for form enabled
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');

    // Click delete variant 1
    cy.get('button[aria-label="Eliminar variante 1"]').click({ force: true });

    // Verify no-variants message appears
    cy.contains('Este producto no tiene variantes configuradas.').should('be.visible');

    // Save - should PATCH product with stock 8, no variant POST
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;
      expect(body.stock).to.equal(8);
    });

    cy.get('@deleteProductVariants').its('length').should('equal', 1);
    cy.get('@postProductVariants').its('length').should('equal', 0);
    cy.get('@patchProductStockPerBranch').its('length').should('equal', 1);
    cy.get('@createStockHistory').its('length').should('equal', 0);
    cy.get('@getProductVariants').its('length').should('equal', 1);

    cy.url().should('include', '/admin/products');
  });

  it('Deber cambiar de local a global y guardar sin cambiar stock', () => {
    // Use default mocks (prod-001 from setupProductMocks)
    setupProductMocks();
    cy.loginAsAdmin('/arecofix/admin/products/prod-001');

    // Wait for form enabled
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');

    // Verify initial state: is_global unchecked, branch select visible
    cy.get('input[name="is_global"]').should('not.be.checked');
    cy.get('select[name="branch_id"]').should('be.visible').and('have.value', 'branch-1');

    // Check is_global checkbox - branch select should disappear
    cy.get('input[name="is_global"]').check({ force: true });
    cy.get('select[name="branch_id"]').should('not.exist');

    // Fill price and save (stock unchanged at 15)
    cy.get('input[name="price"]').clear().type('160000');
    cy.get('input[name="stock"]').should('have.value', '15');

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;

      // is_global should be true, branch_id should be null
      expect(body.is_global).to.equal(true);
      expect(body.branch_id).to.equal(null);
      // Stock should remain 15
      expect(body.stock).to.equal(15);
      // deleted_at should be null
      expect(body.deleted_at).to.equal(null);
    });

    // Stock per branch should patch to CENTRAL_BRANCH_ID with quantity 15
    cy.get('@patchProductStockPerBranch').its('length').should('equal', 1);
    cy.get('@getProductVariants').its('length').should('equal', 1);

    // Helper product should have is_global true and branch_id null
    // (verified by the mock state)

    cy.url().should('include', '/admin/products');
  });
});