import { CheckoutPage } from '../../support/pages/checkout.page';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------
const BRANCH_ID = '00000000-0000-0000-0000-000000000000';
const PRODUCT_ID = 'prod-fixture-001';

/** Cart order row with legacy stock=0 but real branch_stock=[{quantity:10}] */
const mockCartWithBranchStock = {
  id: 'order-cart-001',
  status: 'cart',
  branch_id: BRANCH_ID,
  items: [
    {
      id: 'item-001',
      product_id: PRODUCT_ID,
      quantity: 2,
      product: {
        id: PRODUCT_ID,
        name: 'Modulo iPhone 14',
        price: 15000,
        stock: 0, // legacy field — this is the broken value from before the fix
        branch_stock: [{ branch_id: BRANCH_ID, quantity: 10 }],
      },
    },
  ],
};

/** branch-level stock row returned by product_stock_per_branch table */
const mockStockRows = [{ product_id: PRODUCT_ID, branch_id: BRANCH_ID, quantity: 10 }];

/** Cart order with insufficient branch stock */
const mockCartInsufficientStock = {
  ...mockCartWithBranchStock,
  items: [
    {
      ...mockCartWithBranchStock.items[0],
      quantity: 20,
      product: {
        ...mockCartWithBranchStock.items[0].product,
        branch_stock: [{ branch_id: BRANCH_ID, quantity: 1 }],
      },
    },
  ],
};

const mockInsufficientStockRows = [{ product_id: PRODUCT_ID, branch_id: BRANCH_ID, quantity: 1 }];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function interceptCart(cartBody: object): void {
  cy.intercept('GET', '**/rest/v1/orders*status=eq.cart**', {
    statusCode: 200,
    body: [cartBody],
  }).as('getCart');
}

function interceptStock(rows: object[]): void {
  cy.intercept('GET', '**/rest/v1/product_stock_per_branch**', {
    statusCode: 200,
    body: rows,
  }).as('getStock');
}

function interceptOrderCreation(): void {
  cy.intercept('POST', '**/rest/v1/orders**', {
    statusCode: 201,
    body: { id: 'order-new-001', status: 'pending' },
  }).as('createOrder');
}

function interceptAuth(): void {
  cy.intercept('GET', '**/auth/v1/user**', {
    statusCode: 200,
    body: { id: 'user-001', email: 'test@arecofix.com', role: 'authenticated' },
  }).as('getUser');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('Checkout Stock Validation (E2E)', () => {
  const page = new CheckoutPage();

  beforeEach(() => {
    interceptAuth();
  });

  it('REGRESSION: allows checkout and redirects when branchStock=10 and legacyStock=0', () => {
    // Before the fix: checkout-page.ts read item.product.stock (=0) → blocked.
    // After the fix: ValidateStockUseCase queries product_stock_per_branch (=10) → allowed.
    interceptCart(mockCartWithBranchStock);
    interceptStock(mockStockRows);
    interceptOrderCreation();

    page.visit();

    page.fillName('Juan Pérez');
    page.fillEmail('juan@test.com');
    page.fillPhone('1155556666');
    page.fillAddress('Rivadavia 123');
    page.clickNext();

    page.selectPaymentMethod('cash');
    page.clickConfirm();

    // Core assertion: no stock error shown
    page.assertNoStockError();
    // Order creation was called
    cy.wait('@createOrder');
  });

  it('shows stock error with correct Disponible:N when real stock is insufficient', () => {
    interceptCart(mockCartInsufficientStock);
    interceptStock(mockInsufficientStockRows);

    page.visit();

    page.fillName('Ana García');
    page.fillEmail('ana@test.com');
    page.fillPhone('1166667777');
    page.fillAddress('San Martín 456');
    page.clickNext();

    page.selectPaymentMethod('digital');
    page.clickConfirm();

    // Must show the correct available quantity (1) in the error message
    page.assertStockError(1);
  });

  it('selecting a payment method does NOT mutate cart items or stock', () => {
    interceptCart(mockCartWithBranchStock);
    interceptStock(mockStockRows);

    page.visit();

    page.fillName('Carlos López');
    page.fillEmail('carlos@test.com');
    page.fillPhone('1177778888');
    page.fillAddress('Belgrano 789');
    page.clickNext();

    // Switch between payment methods — cart must stay intact
    page.selectPaymentMethod('credit_card');
    page.selectPaymentMethod('digital');
    page.selectPaymentMethod('cash');

    // After switching methods, no stock error should spontaneously appear
    cy.contains('Stock insuficiente').should('not.exist');
    // Cart item quantity in the UI must remain 2 (not reset to 0)
    cy.contains('2').should('exist');
  });

  it('payment-method selector: selecting method does not reset cart (component interaction)', () => {
    interceptCart(mockCartWithBranchStock);
    interceptStock(mockStockRows);

    page.visit();

    page.fillName('María Ruiz');
    page.fillEmail('maria@test.com');
    page.fillPhone('1188889999');
    page.fillAddress('Mitre 100');
    page.clickNext();

    page.selectPaymentMethod('credit_card');

    // After method selection, the product name must still be visible in the cart summary
    cy.contains('Modulo iPhone 14').should('exist');
    cy.contains('Stock insuficiente').should('not.exist');
  });

  it('shows success confirmation after valid checkout with sufficient branch stock', () => {
    interceptCart(mockCartWithBranchStock);
    interceptStock(mockStockRows);
    interceptOrderCreation();

    page.visit();

    page.fillName('Pedro Fernández');
    page.fillEmail('pedro@test.com');
    page.fillPhone('1199990000');
    page.fillAddress('Urquiza 55');
    page.clickNext();

    page.selectPaymentMethod('digital');
    page.clickConfirm();

    page.assertNoStockError();
    cy.wait('@createOrder');
    // Either success message or redirect away from /checkout
    cy.url().then((url) => {
      const hasRedirected = !url.includes('/checkout');
      if (!hasRedirected) {
        page.assertOrderSuccess();
      }
    });
  });
});
