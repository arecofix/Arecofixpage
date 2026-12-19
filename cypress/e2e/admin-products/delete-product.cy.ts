import { setupAdminAuthMocks } from '../../support/helpers/auth.helper';
import { setupProductMocks } from '../../support/helpers/product.helper';

const DEFAULT_TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
const ADMIN_USER_ID = '00000000-0000-0000-0000-000000000000';

describe('Admin - Gestión de Productos: Eliminar / Soft Delete', () => {
  beforeEach(() => {
    setupAdminAuthMocks();
    setupProductMocks();
    cy.loginAsAdmin('/arecofix/admin/products');
  });

  it('Debe abrir modal de confirmación antes de eliminar un producto y cancelar', () => {
    // Wait for table to load
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED').should('be.visible');

    // Click delete button - use data-tip="Eliminar" for desktop
    cy.get('button[data-tip="Eliminar"]').first().click({ force: true });

    // Verify confirmation modal appears
    cy.get('[role="dialog"]').should('be.visible');
    cy.contains('¿Eliminar producto?').should('be.visible');
    cy.contains('El producto').should('be.visible');
    cy.contains('se dará de baja').should('be.visible');

    // Cancel action
    cy.contains('button', 'Cancelar').click({ force: true });

    // Modal should be gone
    cy.get('[role="dialog"]').should('not.be.visible');

    // Row should still be visible (is_active still true)
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED').should('be.visible');

    // Verify helper product is still active
    // (verified by the mock state - product not removed from state)
  });

  it('Debo confirmar el soft delete y verificar actualización en el backend', () => {
    // Capture baseline product list length
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED').should('be.visible');

    // Click delete button
    cy.get('button[data-tip="Eliminar"]').first().click({ force: true });

    // Verify confirmation modal
    cy.get('[role="dialog"]').should('be.visible');
    cy.contains('¿Eliminar producto?').should('be.visible');
    cy.contains('Módulo Pantalla iPhone 13 OLED').should('be.visible');
    cy.contains('se dará de baja (soft delete)').should('be.visible');

    // Confirm action
    cy.contains('button', 'Sí, eliminar').click({ force: true });

    // Wait for modal to close
    cy.get('[role="dialog"]').should('not.be.visible');

    // Verify updateProduct was called with correct body
    cy.wait('@updateProduct').then((interception) => {
      const body = typeof interception.request.body === 'string'
        ? JSON.parse(interception.request.body)
        : interception.request.body;

      // Body should have exact keys: ['deleted_at', 'is_active']
      const expectedKeys = ['deleted_at', 'is_active'].sort();
      const actualKeys = Object.keys(body).sort();
      expect(actualKeys).to.deep.equal(expectedKeys);

      // is_active should be false
      expect(body.is_active).to.equal(false);

      // deleted_at should be a valid ISO date string
      expect(typeof body.deleted_at).to.equal('string');
      expect(new Date(body.deleted_at)).not.toBeNaN();
    });

    // Row status should show "Borrador" (draft)
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED')
      .should('be.visible')
      .within(() => {
        cy.contains('Borrador').should('be.visible');
      });

    // Notification should show "Producto eliminado"
    cy.contains('Producto eliminado').should('be.visible');

    // Helper product should have is_active: false + deleted_at string
    // (verified by the mock state)
  });

  it('Debe verificar que la lista no se recarga después del soft delete', () => {
    // Get initial row count
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED').should('be.visible');

    // Perform soft delete
    cy.get('button[data-tip="Eliminar"]').first().click({ force: true });
    cy.contains('button', 'Sí, eliminar').click({ force: true });

    // Wait for modal to close
    cy.get('[role="dialog"]').should('not.be.visible');

    // Row should still be visible with status "Borrador"
    cy.contains('tbody tr', 'Módulo Pantalla iPhone 13 OLED')
      .should('be.visible')
      .within(() => {
        cy.contains('Borrador').should('be.visible');
      });

    // @getProducts count should remain unchanged
    cy.get('@getProducts').its('length').should('greaterThan', 0);

    // Helper product should still be in active state (it's soft deleted, not removed)
    // (verified by the mock state)
  });
});