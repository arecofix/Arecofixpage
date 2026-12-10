/**
 * Checkout Page Object Model
 * Encapsulates all selector logic for checkout E2E tests.
 */
export class CheckoutPage {
  visit(): void {
    cy.visit('/checkout');
  }

  fillName(value: string): void {
    cy.get('[data-testid="checkout-name"]').clear().type(value);
  }

  fillEmail(value: string): void {
    cy.get('[data-testid="checkout-email"]').clear().type(value);
  }

  fillPhone(value: string): void {
    cy.get('[data-testid="checkout-phone"]').clear().type(value);
  }

  fillAddress(street: string): void {
    cy.get('[data-testid="checkout-address"]').clear().type(street);
  }

  clickNext(): void {
    cy.get('[data-testid="checkout-next"]').click();
  }

  selectPaymentMethod(method: 'credit_card' | 'digital' | 'cash'): void {
    cy.get(`[data-testid="payment-method-${method}"]`).check({ force: true });
  }

  clickConfirm(): void {
    cy.get('[data-testid="checkout-confirm"]').click();
  }

  assertNoStockError(): void {
    cy.contains('Stock insuficiente').should('not.exist');
  }

  assertStockError(available: number): void {
    cy.contains(`Disponible: ${available}`).should('be.visible');
  }

  assertOrderSuccess(): void {
    // Either a confirmation message or URL change signals success
    cy.contains(/Pedido Registrado|pedido confirmado/i, { timeout: 8000 }).should('be.visible');
  }
}
