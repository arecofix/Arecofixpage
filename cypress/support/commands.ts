/// <reference types="cypress" />
// ***********************************************
// This example commands.ts shows you how to
// create various custom commands and overwrite
// existing commands.
//
// For more comprehensive examples of custom
// commands please read more here:
// https://on.cypress.io/custom-commands
// ***********************************************
//
//
// -- This is a parent command --
// Cypress.Commands.add('login', (email, password) => { ... })
//
//
// -- This is a child command --
// Cypress.Commands.add('drag', { prevSubject: 'element'}, (subject, options) => { ... })
//
//
// -- This is a dual command --
// Cypress.Commands.add('dismiss', { prevSubject: 'optional'}, (subject, options) => { ... })
//
//
// -- This will overwrite an existing command --
// Cypress.Commands.overwrite('visit', (originalFn, url, options) => { ... })
//
import { 
  buildMockSession, 
  buildMockProfile, 
  buildMockTenant, 
  buildMockBranch 
} from './mock-factories';

export {};

Cypress.Commands.overwrite('visit', (originalFn, url, options) => {
  let target = url;
  if (typeof target === 'string' && !target.startsWith('http://') && !target.startsWith('https://')) {
    const rawBase = Cypress.config('baseUrl') || 'http://localhost:4200';
    let baseOrigin = 'http://localhost:4200';
    try {
      baseOrigin = new URL(rawBase).origin;
    } catch {}

    let path = target;
    if (!path.startsWith('/')) {
      path = '/' + path;
    }
    
    target = `${baseOrigin}${path}`;
  }
  return originalFn(target, options);
});

declare global {
  namespace Cypress {
    interface Chainable<Subject = any> {
      loginAsAdmin(url?: string, options?: { isTauri?: boolean }): Chainable<void>;
      loginRealAdmin(url?: string, options?: { isTauri?: boolean }): Chainable<void>;
      setupCheckoutSession(): Chainable<void>;
      loginAsTestUser(url?: string): Chainable<void>;
      addProductToCart(productSlugOrId: string, quantity?: number): Chainable<void>;
      /**
       * Login as any user by providing a custom session and profile.
       * Use this for testing student/non-admin user flows.
       */
      loginAsUser(url: string, session: Record<string, unknown>, profile: Record<string, unknown>): Chainable<void>;
    }
  }
}

Cypress.Commands.add('loginRealAdmin', (url = '/', options: { isTauri?: boolean } = {}) => {
  const session = {
    provider_token: null,
    access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoxODIzOTY5ODAxLCJzdWIiOiIxMTExMTExMS0xMTExLTExMTEtMTExMS0xMTExMTExMTExMTEiLCJlbWFpbCI6ImFkbWluQGFyZWNvZml4LmNvbS5hciIsInBob25lIjoiIiwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiZW1haWwiLCJwcm92aWRlcnMiOlsiZW1haWwiXX0sInVzZXJfbWV0YWRhdGEiOnsicm9sZSI6InN1cGVyX2FkbWluIn0sInJvbGUiOiJhdXRoZW50aWNhdGVkIiwidGVuYW50X2lkIjoiYmJhMjZjY2QtNTljZS00NzFjLWFhYzAtNGMxZjU1MTNkZTNiIiwiaWF0IjoxNzkyNDMzODAxfQ.gMKSwmTm-eHH0vlUcABtx7WDAj6SHvY0-saIrc4HdkI',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'fake-refresh-token',
    token_type: 'bearer',
    user: {
      id: '11111111-1111-1111-1111-111111111111',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'admin@arecofix.com.ar',
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { role: 'super_admin' },
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  };

  const fakeProfile = {
    id: session.user.id,
    email: 'admin@arecofix.com.ar',
    role: 'super_admin',
    tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b',
    branch_id: 'de967f68-7b15-44c0-bc98-952ccf06e1e5',
    first_name: 'Admin',
    last_name: 'Test',
    is_active: true
  };

  cy.intercept('**/rest/v1/profiles*', (req) => {
    const wantsObject = String(req.headers['accept'])?.includes('application/vnd.pgrst.object');
    req.reply({
      statusCode: 200,
      body: wantsObject ? fakeProfile : [fakeProfile]
    });
  }).as('getProfile');

  // Intercept other basic things like branches/tenants that could fail in online mock mode
  cy.intercept('**/rest/v1/tenants*', (req) => { const mock = { id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b', name: 'Arecofix', slug: 'arecofix', is_active: true, features: { hasProducts: true, hasServices: true, hasCourses: true, hasRepairs: true, hasBlog: true } }; req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mock : [mock] }); }).as('getTenants');

  cy.intercept('GET', '**/rest/v1/branches*', (req) => { const mock = { id: 'de967f68-7b15-44c0-bc98-952ccf06e1e5', name: 'Sede Central', slug: null, is_active: true, tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b' }; req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mock : [mock] }); }).as('getBranches');

  cy.intercept('GET', '**/auth/v1/user', {
    statusCode: 200,
    body: session.user
  }).as('getUser');

  cy.intercept('POST', '**/auth/v1/token*', {
    statusCode: 200,
    body: {
      access_token: session.access_token,
      token_type: session.token_type,
      expires_in: session.expires_in,
      expires_at: session.expires_at,
      refresh_token: session.refresh_token,
      user: session.user
    }
  }).as('refreshToken');

  const targetUrl = (options.isTauri && !url.startsWith('/#')) ? `/#${url.startsWith('/') ? url : '/' + url}` : url;

  cy.visit(targetUrl, {
    failOnStatusCode: false,
    onBeforeLoad: (win) => {
      // Inject auth token BEFORE Angular initializes
      win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
      win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
      win.localStorage.setItem(`arecofix_profile_${session.user.id}`, JSON.stringify(fakeProfile));
      win.localStorage.setItem('supabase-remember-me', 'true');
      win.localStorage.setItem('arecofix_current_branch_id', 'de967f68-7b15-44c0-bc98-952ccf06e1e5');
      win.localStorage.setItem('arecofix_admin_branch_id', 'de967f68-7b15-44c0-bc98-952ccf06e1e5');
      win.localStorage.setItem('cypress-test', 'true');
        win.localStorage.removeItem('cart_session_id');
        win.localStorage.setItem('cart_session_id', '00000000-0000-0000-0000-000000000000');
      
      if (options.isTauri) {
        // Forzar Tauri para validación offline absoluta
        (win as any).__TAURI__ = true;
      }
    }
  });
});

Cypress.Commands.add('loginAsAdmin', (url = '/', options = {}) => {
  const session = {
    provider_token: null,
    access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoyMDY3MjQwMjA4LCJzdWIiOiJtb2NrLWFkbWluLWlkIiwiZW1haWwiOiJhZG1pbkBhcmVjb2ZpeC5jb20uYXIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsInRlbmFudF9pZCI6ImJiYTI2Y2NkLTU5Y2UtNDcxYy1hYWMwLTRjMWY1NTEzZGUzYiIsImFwcF9tZXRhZGF0YSI6eyJwcm92aWRlciI6ImVtYWlsIiwicHJvdmlkZXJzIjpbImVtYWlsIl19LCJ1c2VyX21ldGFkYXRhIjp7InJvbGUiOiJzdXBlcl9hZG1pbiJ9fQ.bF2zng6HYDH92h7zFQV5UpXp1Ii0BNIIDBpBy5agUsk',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'fake-refresh-token',
    token_type: 'bearer',
    user: {
      id: '00000000-0000-0000-0000-000000000000',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'admin@arecofix.com',
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { role: 'super_admin' },
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  };

  // 1. PRIMERO definimos los interceptores

  const catchAllRestUrl =
    /\/rest\/v1\/(?!(?:products|product_variants|product_stock_per_branch|brands|branches|orders|order_items|categories|suppliers|stock_history|courses|course_certificates|rpc\/get_public_stock_batch)(?:[?#/]|$))/;

  cy.intercept({ method: 'GET', url: catchAllRestUrl }, (req) => {
    req.reply({
      statusCode: 200,
      headers: { 'content-range': '0-0/0', 'Content-Range': '0-0/0' },
      body: []
    });
  }).as('catchAllSupabase');

  // Intercept the /auth/v1/user call
  cy.intercept('GET', '**/auth/v1/user', {
    statusCode: 200,
    body: session.user
  }).as('getUser');

  cy.intercept('POST', '**/auth/v1/token*', {
    statusCode: 200,
    body: {
      access_token: session.access_token,
      token_type: session.token_type,
      expires_in: session.expires_in,
      expires_at: session.expires_at,
      refresh_token: session.refresh_token,
      user: session.user
    }
  }).as('refreshToken');

  const mockProfile = {
    id: '00000000-0000-0000-0000-000000000000',
    email: 'admin@arecofix.com',
    role: 'super_admin',
    first_name: 'Admin',
    last_name: 'Test',
    is_active: true,
    branch_id: 'de967f68-7b15-44c0-bc98-952ccf06e1e5'
  };

  cy.intercept('**/rest/v1/profiles*', (req) => {
    req.reply({
      statusCode: 200,
      body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mockProfile : [mockProfile]
    });
  }).as('getProfile');

  cy.intercept('GET', '**/rest/v1/v_unified_clients*', {
    statusCode: 200,
    headers: {
      'content-range': '0-1/2'
    },
    body: [{
      ...mockProfile,
      source: 'profile',
      repair_count: 0,
      order_count: 0
    }]
  }).as('getUnifiedClientsGlobal');

  // Mock Dashboard RPCs
  cy.intercept('POST', '**/rest/v1/rpc/get_dashboard_stats_v2*', {
    statusCode: 200,
    body: {
      users: 15,
      products: 120,
      sales: 45,
      devices_fixed: 89,
      products_chart: [
        { name: 'Módulo iPhone 11', quantity: 12 },
        { name: 'Batería Samsung S20', quantity: 8 },
        { name: 'Pin de Carga Tipo C', quantity: 25 }
      ],
      category_chart: [
        { name: 'Reparaciones', count: 45 },
        { name: 'Accesorios', count: 30 },
        { name: 'Repuestos', count: 25 }
      ]
    }
  }).as('getLegacyStats');

  cy.intercept('POST', '**/rest/v1/rpc/get_financial_analytics_v3*', {
    statusCode: 200,
    body: {
      total_gross_revenue: 1500000,
      total_cost: 400000,
      current_month_gross: 250000,
      current_month_cost: 60000,
      monthly_breakdown: [
        { period: '2025-01', gross_revenue: 200000, cost: 50000, repairs_revenue: 150000, sales_revenue: 50000, repairs_cost: 20000, sales_cost: 30000 },
        { period: '2025-02', gross_revenue: 250000, cost: 60000, repairs_revenue: 180000, sales_revenue: 70000, repairs_cost: 25000, sales_cost: 35000 }
      ]
    }
  }).as('getFinanceStats');



  const mockTenant = { id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b', name: 'Arecofix', slug: 'arecofix', is_active: true, usd_rate: 1000 };
  
  cy.intercept('**/rest/v1/tenants*', (req) => {
    req.reply({
      statusCode: 200,
      body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mockTenant : [mockTenant]
    });
  }).as('getTenants');

  cy.intercept('**/rest/v1/public_tenant_profile*', (req) => {
    req.reply({
      statusCode: 200,
      body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mockTenant : [mockTenant]
    });
  }).as('getPublicTenantProfile');

  const mockBranch = { id: 'branch-1', name: 'Sede Central', slug: null, is_active: true, tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b' };

  cy.intercept('GET', '**/rest/v1/branches*', (req) => {
    req.reply({
      statusCode: 200,
      body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mockBranch : [mockBranch]
    });
  }).as('getBranches');

  const targetUrl = (options.isTauri && !url.startsWith('/#')) ? `/#${url.startsWith('/') ? url : '/' + url}` : url;

  // 2. Ejecutamos un cy.visit rápido a la raíz con onBeforeLoad
  // Esto garantiza que el origen es correcto y que el token se inyecta ANTES de que Angular y Supabase se inicialicen.
  cy.visit(targetUrl, { 
    failOnStatusCode: false,
    onBeforeLoad: (win) => {
      win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
      win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
      win.localStorage.setItem('arecofix_profile_mock-admin-id', JSON.stringify(mockProfile));
      win.localStorage.setItem('supabase-remember-me', 'true');
      win.localStorage.setItem('arecofix_current_branch_id', 'branch-1');
      win.localStorage.setItem('arecofix_admin_branch_id', 'branch-1');
      win.localStorage.setItem('cypress-test', 'true');
        win.localStorage.removeItem('cart_session_id');
        win.localStorage.setItem('cart_session_id', '00000000-0000-0000-0000-000000000000');
      
      if (options.isTauri) {
        (win as any).__TAURI__ = true;
      }
    }
  });
});

Cypress.Commands.add('setupCheckoutSession', () => {
  const session = buildMockSession();
  const profile = buildMockProfile();
  const tenant = buildMockTenant();
  const branch = buildMockBranch();

  // Inject session into local storage BEFORE anything loads
  cy.window().then(w => w.indexedDB.deleteDatabase('ArecofixOfflineDB'));
    cy.on('window:before:load', (win) => {
    win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
    win.localStorage.clear();
        win.localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
        win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(session));
    win.localStorage.setItem('arecofix_current_branch_id', branch.id);
  });

  // Basic intercepts required for the app to function
  cy.intercept('**/rest/v1/profiles*', (req) => {
    req.reply({
      statusCode: 200,
      body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? profile : [profile]
    });
  }).as('getProfile');

  cy.intercept('**/rest/v1/tenants*', (req) => { req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? tenant : [tenant] }); }).as('getTenant');

  cy.intercept('GET', '**/rest/v1/companies*', {
    statusCode: 200,
    body: [{ id: 'company-1', name: 'Arecofix' }]
  }).as('getCompany');

  cy.intercept('GET', '**/rest/v1/branches*', (req) => { req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? branch : [branch] }); }).as('getBranch');

  // Supabase auth user
  cy.intercept('GET', '**/auth/v1/user', {
    statusCode: 200,
    body: session.user
  }).as('getUser');
});

/**
 * Login as any user — accepts a custom session and profile.
 * Ideal for testing student or customer role flows.
 * 
 * IMPORTANT: Uses a real JWT structure (same admin JWT) but overrides profile/user
 * intercepts to simulate a different role. This ensures authGuard passes (it validates
 * the JWT signature via supabase.auth.getSession) while the component sees the desired profile.
 */
Cypress.Commands.add('loginAsUser', (url: string, session: Record<string, unknown>, profile: Record<string, unknown>) => {
  const user = session['user'] as Record<string, unknown>;
  const userId = user?.['id'] as string;
  const userEmail = user?.['email'] as string;

  // We must use the valid admin JWT structure for the access_token since Supabase client
  // validates the token signature. We then override all profile/user endpoints to return
  // the desired user data (student, customer, etc.)
  const validAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoyMDY3MjQwMjA4LCJzdWIiOiJtb2NrLWFkbWluLWlkIiwiZW1haWwiOiJhZG1pbkBhcmVjb2ZpeC5jb20uYXIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsInRlbmFudF9pZCI6ImJiYTI2Y2NkLTU5Y2UtNDcxYy1hYWMwLTRjMWY1NTEzZGUzYiIsImFwcF9tZXRhZGF0YSI6eyJwcm92aWRlciI6ImVtYWlsIiwicHJvdmlkZXJzIjpbImVtYWlsIl19LCJ1c2VyX21ldGFkYXRhIjp7InJvbGUiOiJjdXN0b21lciJ9fQ.bF2zng6HYDH92h7zFQV5UpXp1Ii0BNIIDBpBy5agUsk';

  // Build the full session object to inject
  const fullSession = {
    ...session,
    access_token: validAccessToken,
    user: {
      ...user,
      // Override user_metadata to match the desired role (not super_admin)
      user_metadata: { role: (profile as any)['role'] || 'customer' }
    }
  };

  // Set up catch-all as LOW-PRIORITY fallback (registered before specific intercepts)
  // Note: specific intercepts registered in beforeEach() BEFORE calling loginAsUser() take priority.
  // cy.intercept('**/rest/v1/**', { statusCode: 200, body: [] }).as('catchAllRest');
  // cy.intercept('**/rpc/**', { statusCode: 200, body: [] }).as('catchAllRpc');

  // ── Auth endpoints ──────────────────────────────────────────────────────────

  // Override /auth/v1/user to return the user data
  cy.intercept('GET', '**/auth/v1/user', {
    statusCode: 200,
    body: { ...user, user_metadata: { role: (profile as any)['role'] || 'customer' } }
  }).as('getAuthUser');

  // Intercept the session validation endpoint
  cy.intercept('GET', '**/auth/v1/session', {
    statusCode: 200,
    body: {
      access_token: validAccessToken,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'fake-refresh-token',
      user: { ...user, user_metadata: { role: (profile as any)['role'] || 'customer' } }
    }
  }).as('getSession');

  cy.intercept('POST', '**/auth/v1/token*', {
    statusCode: 200,
    body: {
      access_token: validAccessToken,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'fake-refresh-token',
      user: { ...user, user_metadata: { role: (profile as any)['role'] || 'customer' } }
    }
  }).as('refreshToken');

  // ── REST endpoints ──────────────────────────────────────────────────────────

  cy.intercept('**/rest/v1/profiles*', (req) => {
    const wantsObject = String(req.headers['accept'])?.includes('application/vnd.pgrst.object');
    req.reply({ statusCode: 200, body: wantsObject ? profile : [profile] });
  }).as('getProfile');

  cy.intercept('**/rest/v1/tenants*', (req) => { const mock = { id: (profile as any)?.tenant_id || 'bba26ccd-59ce-471c-aac0-4c1f5513de3b', name: 'Arecofix', slug: 'arecofix', is_active: true, usd_rate: 1000 }; req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mock : [mock] }); }).as('getTenants');

  cy.intercept('**/rest/v1/public_tenant_profile*', (req) => { const mock = { id: (profile as any)?.tenant_id || 'bba26ccd-59ce-471c-aac0-4c1f5513de3b', name: 'Arecofix', slug: 'arecofix', is_active: true, usd_rate: 1000, currency: 'ARS', tax_percentage: 21, branding_settings: { primary_color: '#3b82f6' } }; req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mock : [mock] }); }).as('getPublicTenantProfile');

  cy.intercept('**/rest/v1/branches*', (req) => { const mock = { id: 'branch-1', name: 'Sede Central', slug: null, is_active: true }; req.reply({ statusCode: 200, body: String(req.headers['accept'])?.includes('application/vnd.pgrst.object') ? mock : [mock] }); }).as('getBranches');

  // Visit with token pre-injected so Supabase can bootstrap from localStorage
  cy.visit(url, {
    failOnStatusCode: false,
    onBeforeLoad: (win) => {
      // Store the session in the same format Supabase expects
      const storageKey = `sb-db-auth-token`;
      win.localStorage.setItem(storageKey, JSON.stringify(fullSession));
      win.localStorage.setItem('sb-db.arecofix.com.ar-auth-token', JSON.stringify(fullSession));
      win.localStorage.setItem(`arecofix_profile_${userId}`, JSON.stringify(profile));
      win.localStorage.setItem('supabase-remember-me', 'true');
      win.localStorage.setItem('arecofix_current_branch_id', 'branch-1');
      const currentTenantId = (profile as any)?.tenant_id || 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
      win.localStorage.setItem('arecofix_tenant_id', currentTenantId);
      win.localStorage.setItem('cypress-test', 'true');
        win.localStorage.removeItem('cart_session_id');
        win.localStorage.setItem('cart_session_id', '00000000-0000-0000-0000-000000000000');
      
      // Clear IndexedDB cache to prevent stale data from prior tests
      if ((win as any).indexedDB) {
        (win as any).indexedDB.deleteDatabase('ArecofixOfflineDB');
      }
    }
  });
});



Cypress.Commands.add('loginAsTestUser', (url = '/') => {
  const session = {
    provider_token: null,
    access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoyMDY3MjQwMjA4LCJzdWIiOiIxMTExMTExMS0xMTExLTExMTEtMTExMS0xMTExMTExMTExMTEiLCJlbWFpbCI6InRlc3RAYXJlY29maXguY29tIiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQiLCJ0ZW5hbnRfaWQiOiJiYmEyNmNjZC01OWNlLTQ3MWMtYWFjMC00YzFmNTUxM2RlM2IiLCJhcHBfbWV0YWRhdGEiOnsicHJvdmlkZXIiOiJlbWFpbCIsInByb3ZpZGVycyI6WyJlbWFpbCJdfSwidXNlcl9tZXRhZGF0YSI6eyJyb2xlIjoidXNlciJ9fQ.bF2zng6HYDH92h7zFQV5UpXp1Ii0BNIIDBpBy5agUsk',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'fake-refresh-token',
    token_type: 'bearer',
    user: {
      id: '11111111-1111-1111-1111-111111111111',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'test@arecofix.com',
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { role: 'user' },
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  };

  const profile = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'test@arecofix.com',
    role: 'user',
    first_name: 'Juan',
    last_name: 'Pérez',
    tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b',
    is_active: true
  };

  cy.loginAsUser(url, session, profile);
});

Cypress.Commands.add('addProductToCart', (productSlugOrId: string, quantity = 1) => {
  const targetUrl = productSlugOrId.includes('/') ? productSlugOrId : `/productos/detalle/${productSlugOrId}`;
  cy.visit(targetUrl);
  for (let i = 0; i < quantity; i++) {
    cy.get('[data-cy="add-to-cart"]').should('be.visible').click();
  }
});
