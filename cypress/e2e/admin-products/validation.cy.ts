import { setupAdminAuthMocks } from '../../support/helpers/auth.helper';
import { setupProductMocks } from '../../support/helpers/product.helper';

describe('Admin - Gestión de Productos: Validación', () => {
  beforeEach(() => {
    setupAdminAuthMocks();
    setupProductMocks();
    cy.loginAsAdmin('/arecofix/admin/products/new');
    cy.intercept('POST', '**/rest/v1/products*', cy.spy().as('createProductSpy'));
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled');
  });

  const assertNoPost = () => {
    cy.get('@createProductSpy').should((spy) => {
      expect((spy as unknown as { called: boolean }).called).to.equal(false);
    });
  };

  it('No permite enviar el formulario sin nombre', () => {
    cy.get('input[name="name"]').clear();
    cy.get('input[name="price"]').clear().type('15000');
    cy.get('input[name="stock"]').clear().type('5');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'El nombre del producto es obligatorio').should('be.visible');
    assertNoPost();
  });

  it('No permite precio negativo o cero', () => {
    cy.get('input[name="name"]').type('Producto Inválido');
    cy.get('input[name="price"]').clear().type('-500');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'El precio debe ser mayor a 0.').should('be.visible');
    assertNoPost();
  });

  it('No permite stock negativo', () => {
    cy.get('input[name="name"]').type('Producto Inválido');
    cy.get('input[name="price"]').clear().type('1000');
    cy.get('input[name="stock"]').clear().type('-10');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'El stock no puede ser negativo').should('be.visible');
    assertNoPost();
  });

  it('No permite precio de oferta mayor al precio de venta', () => {
    cy.get('input[name="name"]').type('Producto Oferta Inválida');
    cy.get('input[name="price"]').clear().type('20000');
    cy.get('input[name="sale_price"]').clear().type('30000');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'El precio de oferta no puede superar el precio de venta.').should(
      'be.visible'
    );
    assertNoPost();
  });

  it('No permite costo de compra negativo', () => {
    cy.get('input[name="name"]').type('Producto Costo Inválido');
    cy.get('input[name="price"]').clear().type('10000');
    cy.get('input[name="cost_price"]').clear().type('-10');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'El costo de compra no puede ser negativo').should('be.visible');
    assertNoPost();
  });

  it('No permite variantes sin nombre', () => {
    cy.get('input[name="name"]').type('Producto Con Variante Sin Nombre');
    cy.get('input[name="price"]').clear().type('10000');
    cy.contains('button', 'Agregar Variante').click();
    cy.get('input[name="var_name_0"]').should('be.visible');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'Variante 1: el nombre es obligatorio.').should('be.visible');
    assertNoPost();
  });

  it('No permite variantes con stock negativo', () => {
    cy.get('input[name="name"]').type('Producto Con Variante Stock Negativo');
    cy.get('input[name="price"]').clear().type('10000');
    cy.contains('button', 'Agregar Variante').click();
    cy.get('input[name="var_name_0"]').type('Rojo');
    cy.get('input[name="var_stock_0"]').clear().type('-1');
    cy.contains('button[type="button"]', 'Guardar').should('not.be.disabled').click();

    cy.contains('[role="alert"]', 'Variante 1: el stock debe ser un número entero mayor o igual a 0.').should(
      'be.visible'
    );
    assertNoPost();
  });
});
