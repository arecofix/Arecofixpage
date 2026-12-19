import { setupProductMocks } from '../../support/helpers/product.helper';

const DEFAULT_TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';

describe('Admin - Sincronización Producto - Tienda Pública', () => {
  beforeEach(() => {
    // Set up dolarapi rate
    cy.intercept('GET', 'https://dolarapi.com/v1/dolares/cripto', {
      statusCode: 200,
      body: { compra: 1000 }
    }).as('globalUsdRate');

    setupProductMocks();
    cy.loginAsAdmin('/arecofix/admin/products/new');
    cy.wait(['@getCategories', '@getBrands', '@getBranches']);
  });

  it('Debería crear un producto global ARS, sincronizar en la tienda pública y hacer soft delete', () => {
    // Create a simpler ARS product
    cy.get('input[name="name"]').type('Cargador Sync USB-C');
    cy.get('input[name="name"]').blur();
    // Explicitly fix slug after name change
    cy.get('input[name="slug"]').clear().type('cargador-sync-usb-c');

    cy.get('input[name="price"]').clear().type('25000');
    cy.get('input[name="stock"]').clear().type('10');
    cy.get('input[name="sku"]').type('SKU-SYNC-01');
    cy.get('textarea[name="description"]').type('Cargador sync inicial para tienda');

    // Category and brand can be left default/null
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@createProduct').then((interception) => {
      const createdId = String(
        interception.response?.body?.id ?? ''
      );
      expect(createdId).to.not.equal('');

      // Verify product appears in admin list
      cy.location('pathname').should('eq', '/admin/products');
    });

    // Visit storefront
    cy.visit('/productos');

    // Verify product card visible with correct price and stock
    cy.contains('product-card', 'Cargador Sync USB-C').should('be.visible');

    // Verify two links (image and title) point to the detail page
    cy.get('product-card a').should('have.length', 2);
    cy.get('product-card a').first().invoke('attr', 'href').should('include', '/productos/detalle/cargador-sync-usb-c');
    cy.get('product-card a').last().invoke('attr', 'href').should('include', '/productos/detalle/cargador-sync-usb-c');

    // Verify price display: AR$ 25.000
    cy.contains('span', 'AR$ 25.000').should('be.visible');

    // Verify add-to-cart button is enabled and contains "Añadir al carrito"
    cy.get('button[data-cy="add-to-cart"]').should('not.be.disabled').should('contain.text', 'Añadir al carrito');

    // Visit detail page
    cy.visit('/productos/detalle/cargador-sync-usb-c');

    // Verify detail page elements
    cy.get('h1').should('be.visible').and('contain.text', 'Cargador Sync USB-C');
    // SKU assertion
    cy.get('span.font-mono').should('contain.text', 'SKU: SKU-SYNC-01');
    // Stock regex assertion
    cy.contains('Stock disponible').should('match', /Stock disponible \(10\s+un\.\)/);
    // Description should contain initial description
    cy('#product-description').should('be.visible').and('contain.text', 'Cargador sync inicial para tienda');
    // CTA should be enabled and contain "Agregar al carrito"
    cy.get('[data-cy="add-to-cart"]').should('not.be.disabled').should('contain.text', 'Agregar al carrito');

    // Verify getPublicStockBatch was called
    cy.get('@getPublicStockBatch').its('length').should('greaterThan', 0);

    // Soft delete from admin
    cy.visit(`/arecofix/admin/products/${createdId}`);
    cy.wait('[data-cy="guardar"]').should('not.be.disabled');

    // Edit name and save to trigger update
    cy.get('input[name="name"]').clear().type('Cargador Sync USB-C V2');
    cy.get('input[name="name"]').blur();
    cy.get('input[name="slug"]').clear().type('cargador-sync-v2');
    cy.get('input[name="price"]').clear().type('27500');
    cy.get('input[name="stock"]').clear().type('7');
    cy.get('textarea[name="description"]').clear().type('Cargador sync actualizado para tienda');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.wait('@updateProduct').then(() => {
      // Verify product card updated in list
      cy.visit('/productos');
      cy.contains('product-card', 'Cargador Sync USB-C V2').should('be.visible');
      cy.contains('product-card', 'Cargador Sync USB-C').should('not.exist');
    });

    // Verify old product no longer exists in public storefront
    cy.visit('/productos');
    cy.contains('product-card', 'Cargador Sync USB-C').should('not.be.visible');

    // Visit new detail page - should show updated data
    cy.visit('/productos/detalle/cargador-sync-v2');
    cy.get('h1').should('be.visible').and('contain.text', 'Cargador Sync USB-C V2');
    cy('#product-description').should('contain.text', 'Cargador sync actualizado para tienda');
    cy.contains('Stock disponible').should('match', /Stock disponible \(7\s+un\.\)/);
    cy.get('span.font-mono').should('contain.text', 'SKU: SKU-SYNC-01');
    cy.get('[data-cy="add-to-cart"]').should('not.be.disabled').should('contain.text', 'Añadir al carrito');

    // Price should be AR$ 27.500
    cy.contains('span', 'AR$ 27.500').should('be.visible');

    // Soft delete from admin
    cy.visit(`/arecofix/admin/products/${createdId}`);
    cy.contains('button[data-tip="Eliminar"]').click({ force: true });
    cy.contains('button', 'Sí, eliminar').click({ force: true });

    // Row should show "Borrador" status
    cy.get('[role="dialog"]').should('not.be.visible');
    cy.contains('tbody tr', 'Cargador Sync USB-C V2')
      .should('be.visible')
      .within(() => {
        cy.contains('Borrador').should('be.visible');
      });

    // Notification "Producto eliminado" should appear
    cy.contains('Producto eliminado').should('be.visible');

    // Product should not appear in public storefront anymore
    cy.visit('/productos');
    cy.contains('product-card', 'Cargador Sync USB-C V2').should('not.be.visible');

    // Detail page should show 404/found-empty
    cy.visit('/productos/detalle/cargador-sync-v2');
    cy.get('app-not-found, is-empty').should('be.visible');
    cy.location('pathname').should('eq', '/productos/detalle/cargador-sync-v2');

    // Verify getPublicStockBatch called one more time (total 5 calls)
    cy.get('@getPublicStockBatch').its('length').should('eq', 5);
  });
});