import { setupAdminAuthMocks } from '../../support/helpers/auth.helper';
import { setupProductMocks } from '../../support/helpers/product.helper';

const DEFAULT_TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
const ADMIN_USER_ID = '00000000-0000-0000-0000-000000000000';

const EXPECTED_CREATE_KEYS = [
  'name',
  'slug',
  'sku',
  'barcode',
  'description',
  'price',
  'currency',
  'stock',
  'min_stock_alert',
  'brand_id',
  'category_id',
  'is_active',
  'is_featured',
  'is_global',
  'branch_id',
  'model_id',
  'specifications',
  'image_url',
  'cost_price',
  'meta_title',
  'meta_description',
  'og_image',
  'offer_start_date',
  'offer_end_date',
  'warranty_days',
  'tax_percentage',
  'weight',
  'dimensions',
  'seo_keywords',
  'sale_price',
  'gallery_urls',
  'media_metadata',
  'tenant_id',
].sort();

const FORBIDDEN_TOP_LEVEL_KEYS = [
  'variants',
  'reference_exchange_rate',
  'retail_price',
  'id',
  'condition',
  'warranty_type',
  'tags',
  'supplier_id',
];

const parseBody = (body: unknown): unknown => {
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};

const asRecord = (body: unknown): Record<string, unknown> => {
  const parsed = parseBody(body);
  if (Array.isArray(parsed)) {
    const first = parsed[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : {};
  }
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
};

const getCalls = (alias: string, expectedCount: number) =>
  cy.get(`@${alias}.all`, { timeout: 15000 }).should((calls) => {
    expect((calls as unknown as unknown[]).length).to.equal(expectedCount);
  });

const openNewProductForm = () => {
  cy.loginAsAdmin('/arecofix/admin/products/new');
  cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');
};

describe('Admin - Gestión de Productos: Crear', () => {
  beforeEach(() => {
    setupAdminAuthMocks();
  });

  it('Renderiza el formulario de nuevo producto con valores por defecto', () => {
    setupProductMocks();
    openNewProductForm();

    cy.contains('h2', 'Nuevo Producto').should('be.visible');
    cy.get('input[name="name"]').should('be.visible');
    cy.get('input[name="price"]').should('be.visible');
    cy.get('input[name="stock"]').should('be.visible');
    cy.get('textarea[name="description"]').should('be.visible');

    cy.contains('button[role="radio"]', 'AR$ (Pesos)').should('have.attr', 'aria-checked', 'true');
    cy.contains('button[role="radio"]', 'U$D (Dólares)').should('have.attr', 'aria-checked', 'false');

    cy.get('input[name="is_global"]').should('be.checked');
    cy.get('select[name="branch_id"]').should('not.exist');

    cy.get('input[name="is_active"]').should('be.checked');
    cy.get('input[name="is_featured"]').should('not.be.checked');
    cy.get('input[name="includes_tax"]').should('be.checked');
    cy.get('input[name="free_shipping"]').should('not.be.checked');
    cy.get('select[name="condition"]').should('have.value', 'Nuevo');
    cy.get('select[name="warranty_type"]').should('have.value', 'Sin garantía');
    cy.get('input[name="tax_percentage"]').should('have.value', '21');
    cy.get('input[name="warranty_days"]').should('have.value', '0');

    cy.contains('Este producto no tiene variantes configuradas.').should('be.visible');

    cy.get('select[name="category_id"] option').should('have.length.at.least', 3);
    cy.get('select[name="category_id"]').select('cat-001');
    cy.get('select[name="category_id"]').should('have.value', 'cat-001');
    cy.get('select[name="brand_id"] option').should('have.length.at.least', 3);
  });

  it('Crea un producto local completo, persiste stock, historial y variantes con payload canónico', () => {
    const mocks = setupProductMocks();
    openNewProductForm();

    let createdId = '';

    cy.get('input[name="name"]').type('Cargador Rápido 20W USB-C');
    cy.get('input[name="name"]').blur();
    cy.get('input[name="slug"]').should('have.value', 'cargador-rapido-20w-usb-c');
    cy.get('input[name="slug"]').clear().type('cargador-rapido-20w-usbc');

    cy.get('input[name="price"]').clear().type('25000');
    cy.get('input[name="stock"]').clear().type('10');
    cy.get('input[name="min_stock_alert"]').clear().type('3');
    cy.get('input[name="sku"]').type('CHG-20W-USBC');
    cy.get('input[name="barcode"]').type('7790001234567');
    cy.get('textarea[name="description"]').type(
      'Cargador rápido de 20W con conector USB-C y carga PD.'
    );
    cy.get('select[name="category_id"]').select('cat-001');
    cy.get('select[name="brand_id"]').select('brand-001');
    cy.get('input[name="ml_category_id"]').type('MLA1055');
    cy.get('select[name="condition"]').select('Usado');
    cy.get('input[name="colors"]').type('Negro, Blanco');

    cy.get('input[name="is_global"]').uncheck({ force: true });
    cy.get('select[name="branch_id"]').should('be.visible').and('have.value', 'branch-1');

    cy.get('input[name="is_featured"]').check({ force: true });
    cy.get('input[name="free_shipping"]').check({ force: true });

    cy.get('input[name="cost_price"]').clear().type('12000');
    cy.get('input[name="seo_keywords"]').type('cargador, usb-c, 20w');
    cy.get('input[name="tags"]').type('nuevo, promo');
    cy.get('input[name="warranty_days"]').clear().type('90');
    cy.get('select[name="warranty_type"]').select('Vendedor');
    cy.get('input[name="tax_percentage"]').clear().type('10');
    cy.get('input[name="weight"]').clear().type('0.45');
    cy.get('input[name="dim_l"]').clear().type('20');
    cy.get('input[name="dim_w"]').clear().type('10');
    cy.get('input[name="dim_h"]').clear().type('5');
    cy.get('input[name="sale_price"]').clear().type('23000');

    cy.get('input[name="offer_start_date"]').invoke('val', '2026-12-01T10:00').trigger('input');
    cy.get('input[name="offer_end_date"]').invoke('val', '2026-12-31T10:00').trigger('input');

    cy.get('input[name="supplier_id"]').type('sup-001');
    cy.get('input[name="reference_exchange_rate"]').clear().type('1300');

    cy.contains('button', 'Agregar Variante').click();
    cy.get('input[name="var_name_0"]').should('be.visible').type('Negro');
    cy.get('input[name="var_sku_0"]').type('VAR-NEGRO-20W');
    cy.get('input[name="var_price_0"]').type('24500');
    cy.get('input[name="var_stock_0"]').clear().type('6');

    cy.contains('button', 'Agregar Variante').click();
    cy.get('input[name="var_name_1"]').should('be.visible').type('Blanco');
    cy.get('input[name="var_sku_1"]').type('VAR-BLANCO-20W');
    cy.get('input[name="var_price_1"]').type('25500');
    cy.get('input[name="var_stock_1"]').clear().type('4');

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@createProduct').then((interception) => {
      const body = asRecord(interception.request.body);
      createdId = String(asRecord(interception.response?.body)['id'] ?? '');

      expect(Object.keys(body).sort()).to.deep.equal(EXPECTED_CREATE_KEYS);
      for (const forbidden of FORBIDDEN_TOP_LEVEL_KEYS) {
        expect(body).not.to.have.property(forbidden);
      }

      expect(body['name']).to.equal('Cargador Rápido 20W USB-C');
      expect(body['slug']).to.equal('cargador-rapido-20w-usbc');
      expect(body['sku']).to.equal('CHG-20W-USBC');
      expect(body['barcode']).to.equal('7790001234567');
      expect(body['description']).to.equal(
        'Cargador rápido de 20W con conector USB-C y carga PD.'
      );
      expect(body['price']).to.equal(25000);
      expect(body['currency']).to.equal('ARS');
      expect(body['stock']).to.equal(10);
      expect(body['min_stock_alert']).to.equal(3);
      expect(body['brand_id']).to.equal('brand-001');
      expect(body['category_id']).to.equal('cat-001');
      expect(body['is_active']).to.equal(true);
      expect(body['is_featured']).to.equal(true);
      expect(body['is_global']).to.equal(false);
      expect(body['branch_id']).to.equal('branch-1');
      expect(body['model_id']).to.equal(null);
      expect(body['image_url']).to.equal(null);
      expect(body['cost_price']).to.equal(12000);
      expect(body['meta_title']).to.equal('Cargador Rápido 20W USB-C');
      expect(body['meta_description']).to.equal(
        'Cargador rápido de 20W con conector USB-C y carga PD.'
      );
      expect(body['og_image']).to.equal(null);
      expect(body['offer_start_date']).to.equal(
        new Date('2026-12-01T10:00').toISOString()
      );
      expect(body['offer_end_date']).to.equal(new Date('2026-12-31T10:00').toISOString());
      expect(body['warranty_days']).to.equal(90);
      expect(body['tax_percentage']).to.equal(10);
      expect(body['weight']).to.equal(0.45);
      expect(body['dimensions']).to.deep.equal({ length: 20, width: 10, height: 5 });
      expect(body['seo_keywords']).to.equal('cargador, usb-c, 20w');
      expect(body['sale_price']).to.equal(23000);
      expect(body['gallery_urls']).to.deep.equal([]);
      expect(body['media_metadata']).to.deep.equal([]);
      expect(body['tenant_id']).to.equal(DEFAULT_TENANT_ID);

      const specs = body['specifications'] as Record<string, unknown>;
      expect(specs).to.deep.equal({
        colors: 'Negro, Blanco',
        condition: 'Usado',
        warranty_type: 'Vendedor',
        includes_tax: true,
        free_shipping: true,
        supplier_id: 'sup-001',
        reference_exchange_rate: 1300,
        tags: ['nuevo', 'promo'],
        ml_category_id: 'MLA1055',
      });

      expect(createdId).to.not.equal('');
    });

    cy.location('pathname').should('eq', '/admin/products');

    getCalls('patchProductStockPerBranch', 1).then((calls) => {
      const list = calls as unknown as Array<{
        request: { body: unknown; url: string };
      }>;
      const call = list[0];
      const body = asRecord(call.request.body);

      expect(Object.keys(body).sort()).to.deep.equal(['quantity', 'updated_at']);
      expect(body['quantity']).to.equal(10);
      expect(body['updated_at']).to.be.a('string');
      expect(call.request.url).to.include(`product_id=eq.${createdId}`);
      expect(call.request.url).to.include('branch_id=eq.branch-1');
    });

    getCalls('createStockHistory', 1).then((calls) => {
      const list = calls as unknown as Array<{ request: { body: unknown } }>;
      const body = asRecord(list[0].request.body);

      expect(body['product_id']).to.equal(createdId);
      expect(body['delta']).to.equal(10);
      expect(body['previous_stock']).to.equal(0);
      expect(body['new_stock']).to.equal(10);
      expect(body['reason']).to.equal('initial_stock');
      expect(body['order_id']).to.equal(null);
      expect(body['branch_id']).to.equal('branch-1');
      expect(body['tenant_id']).to.equal(DEFAULT_TENANT_ID);
      expect(body['created_by']).to.equal(ADMIN_USER_ID);
      expect(body['created_at']).to.be.a('string');
    });

    getCalls('getProductVariants', 1).then((calls) => {
      const list = calls as unknown as Array<{ request: { url: string } }>;
      expect(list[0].request.url).to.include(`product_id=eq.${createdId}`);
    });

    getCalls('postProductVariants', 1).then((calls) => {
      const list = calls as unknown as Array<{ request: { body: unknown } }>;
      const parsed = parseBody(list[0].request.body);
      expect(parsed).to.be.an('array').with.length(2);

      const rows = parsed as Array<Record<string, unknown>>;
      for (const row of rows) {
        expect(Object.keys(row).sort()).to.deep.equal([
          'attributes',
          'is_active',
          'name',
          'price',
          'product_id',
          'sku',
          'stock',
          'tenant_id',
          'updated_at',
        ]);
        expect(row).not.to.have.property('id');
        expect(row).not.to.have.property('barcode');
        expect(row['product_id']).to.equal(createdId);
        expect(row['tenant_id']).to.equal(DEFAULT_TENANT_ID);
        expect(row['attributes']).to.deep.equal({});
        expect(row['is_active']).to.equal(true);
        expect(row['updated_at']).to.be.a('string');
      }

      expect(rows[0]['name']).to.equal('Negro');
      expect(rows[0]['sku']).to.equal('VAR-NEGRO-20W');
      expect(rows[0]['price']).to.equal(24500);
      expect(rows[0]['stock']).to.equal(6);
      expect(rows[1]['name']).to.equal('Blanco');
      expect(rows[1]['sku']).to.equal('VAR-BLANCO-20W');
      expect(rows[1]['price']).to.equal(25500);
      expect(rows[1]['stock']).to.equal(4);
    });

    cy.contains('tbody tr', 'Cargador Rápido 20W USB-C').should('be.visible');

    cy.then(() => {
      const created = mocks.products.find((product) => product.id === createdId);
      expect(created, 'producto creado en el mock').to.not.equal(undefined);
      expect(created?.is_global).to.equal(false);
      expect(created?.branch_id).to.equal('branch-1');
      expect(created?.price).to.equal(25000);
    });
  });

  it('Crea un producto global en dólares con stock en la sucursal central', () => {
    const mocks = setupProductMocks();
    openNewProductForm();

    let createdId = '';

    cy.contains('button[role="radio"]', 'U$D (Dólares)').click();
    cy.contains('button[role="radio"]', 'U$D (Dólares)').should(
      'have.attr',
      'aria-checked',
      'true'
    );
    cy.contains('button[role="radio"]', 'AR$ (Pesos)').should(
      'have.attr',
      'aria-checked',
      'false'
    );

    cy.get('input[name="is_global"]').should('be.checked');
    cy.get('select[name="branch_id"]').should('not.exist');

    cy.get('input[name="name"]').type('Cargador Global USD');
    cy.get('input[name="price"]').clear().type('89.5');
    cy.get('input[name="stock"]').clear().type('5');
    cy.get('input[name="sku"]').type('CHG-USD-01');

    cy.get('input[name="is_global"]').should('be.checked');
    cy.get('select[name="branch_id"]').should('not.exist');

    cy.intercept('POST', '**/rest/v1/product_variants*', cy.spy().as('globalVariantPostSpy'));

    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@createProduct').then((interception) => {
      const body = asRecord(interception.request.body);
      createdId = String(asRecord(interception.response?.body)['id'] ?? '');

      expect(body['name']).to.equal('Cargador Global USD');
      expect(body['currency']).to.equal('USD');
      expect(body['price']).to.equal(89.5);
      expect(body['stock']).to.equal(5);
      expect(body['sku']).to.equal('CHG-USD-01');
      expect(body['is_global']).to.equal(true);
      expect(body['branch_id']).to.equal(null);
      expect(createdId).to.not.equal('');
    });

    cy.location('pathname').should('eq', '/admin/products');

    getCalls('patchProductStockPerBranch', 1).then((calls) => {
      const list = calls as unknown as Array<{ request: { body: unknown; url: string } }>;
      const call = list[0];
      const body = asRecord(call.request.body);

      expect(body['quantity']).to.equal(5);
      expect(call.request.url).to.include(`product_id=eq.${createdId}`);
      expect(call.request.url).to.include(`branch_id=eq.${mocks.CENTRAL_BRANCH_ID}`);
    });

    getCalls('createStockHistory', 1).then((calls) => {
      const list = calls as unknown as Array<{ request: { body: unknown } }>;
      const body = asRecord(list[0].request.body);

      expect(body['product_id']).to.equal(createdId);
      expect(body['delta']).to.equal(5);
      expect(body['previous_stock']).to.equal(0);
      expect(body['new_stock']).to.equal(5);
      expect(body['reason']).to.equal('initial_stock');
      expect(body['branch_id']).to.equal(mocks.CENTRAL_BRANCH_ID);
    });

    getCalls('getProductVariants', 1);

    cy.get('@globalVariantPostSpy').should((spy) => {
      expect((spy as unknown as { called: boolean }).called).to.equal(false);
    });

    cy.contains('tbody tr', 'Cargador Global USD').should('be.visible');
  });
});
