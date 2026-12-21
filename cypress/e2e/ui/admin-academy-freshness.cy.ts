/// <reference types="cypress" />

/**
 * Academia: frescura del catálogo admin -> público.
 *
 * Spec completamente mockeada: intercepta REST de `courses`, `course_modules`,
 * certificados y catálogo de materiales para no escribir nunca en la base real.
 * Cubre:
 *  1. El catálogo admin pide `includeInactive` y publica una propuesta pendiente.
 *  2. Editar título/descripción en el admin impacta en `/academy` sin campos legacy.
 *  3. `/academy` oculta cursos inactivos y refresca al recuperar foco sin recargar.
 */

const TENANT_ID = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b';
const ACTIVE_COURSE_ID = '11111111-1111-4111-8111-111111111111';
const PENDING_COURSE_ID = '22222222-2222-4222-8222-222222222222';

interface CourseRow {
  id: string;
  tenant_id: string;
  title: string;
  slug: string;
  description: string;
  short_description: string | null;
  price: number;
  sale_price: number | null;
  level: string;
  duration: string;
  schedule: string;
  image_url: string;
  is_active: boolean;
  is_featured: boolean;
  instructor_name: string | null;
  instructor_id: string | null;
  start_date: string | null;
  classes_count: number;
  hours_content: number;
  hours_practice: number;
  hours_per_week: string | null;
  instructor_role: string | null;
  instructor_bio: string | null;
  instructor_avatar: string | null;
  author_id: string | null;
  audience_list: string[] | null;
  reviews_count: number;
  unlock_strategy: string;
  created_at: string;
  updated_at: string;
}

interface AcademyApiState {
  courses: CourseRow[];
  courseRequests: URL[];
  patchBodies: Record<string, unknown>[];
  publicFetches: number;
}

function makeCourse(
  overrides: Partial<CourseRow> & Pick<CourseRow, 'id' | 'title' | 'slug' | 'description'>,
): CourseRow {
  const timestamp = '2026-01-01T10:00:00.000Z';
  const defaults: Omit<CourseRow, 'id' | 'title' | 'slug' | 'description'> = {
    tenant_id: TENANT_ID,
    short_description: null,
    price: 100000,
    sale_price: 80000,
    level: 'basic',
    duration: '3 meses',
    schedule: 'Lunes y miércoles 18:30 a 21:30',
    image_url: '/assets/img/cursos/1.jpg',
    is_active: true,
    is_featured: false,
    instructor_name: 'Ezequiel Enrico',
    instructor_id: null,
    start_date: null,
    classes_count: 12,
    hours_content: 18,
    hours_practice: 18,
    hours_per_week: '6',
    instructor_role: 'Instructor',
    instructor_bio: null,
    instructor_avatar: null,
    author_id: null,
    audience_list: null,
    reviews_count: 0,
    unlock_strategy: 'ALL_AT_ONCE',
    created_at: timestamp,
    updated_at: timestamp,
  };
  return { ...defaults, ...overrides };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed: unknown = JSON.parse(body);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(body) ? body : {};
}

function readEqFilter(url: URL, column: string): string | null {
  const raw = url.searchParams.get(column);
  if (!raw || !raw.startsWith('eq.')) return null;
  return raw.slice(3);
}

function wantsSingleObject(req: { headers: Record<string, unknown> }): boolean {
  return String(req.headers['accept'] ?? '').includes('application/vnd.pgrst.object');
}

/**
 * Registra interceptores REST stateful (store en memoria por test).
 * Debe llamarse antes de `cy.loginAsAdmin()`.
 */
function registerAcademyApiMocks(initialCourses: CourseRow[]): AcademyApiState {
  const state: AcademyApiState = {
    courses: initialCourses.map((course) => ({ ...course })),
    courseRequests: [],
    patchBodies: [],
    publicFetches: 0,
  };

  cy.intercept('GET', '**/rest/v1/courses*', (req) => {
    const url = new URL(req.url);
    state.courseRequests.push(url);

    const isActiveFilter = url.searchParams.get('is_active');
    if (isActiveFilter === 'eq.true') state.publicFetches += 1;

    let rows = state.courses.map((course) => ({ ...course }));
    const tenantId = readEqFilter(url, 'tenant_id');
    if (tenantId) rows = rows.filter((course) => course.tenant_id === tenantId);
    const id = readEqFilter(url, 'id');
    if (id) rows = rows.filter((course) => course.id === id);
    const slug = readEqFilter(url, 'slug');
    if (slug) rows = rows.filter((course) => course.slug === slug);

    if (isActiveFilter === 'eq.true') {
      rows = rows.filter((course) => course.is_active === true);
    } else if (isActiveFilter === 'eq.false') {
      rows = rows.filter((course) => course.is_active === false);
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));

    if (wantsSingleObject(req)) {
      if (rows.length === 1) {
        req.reply({ statusCode: 200, body: rows[0] });
      } else {
        req.reply({
          statusCode: 406,
          body: {
            code: 'PGRST116',
            message: 'JSON object requested, multiple (or no) rows returned',
          },
        });
      }
      return;
    }

    req.reply({ statusCode: 200, body: rows });
  }).as('getCourses');

  cy.intercept('PATCH', '**/rest/v1/courses*', (req) => {
    const url = new URL(req.url);
    const id = readEqFilter(url, 'id');
    const body = parseJsonBody(req.body);
    state.patchBodies.push(body);

    const index = state.courses.findIndex((course) => course.id === id);
    if (index < 0) {
      req.reply({
        statusCode: 406,
        body: { code: 'PGRST116', message: 'No matching course to update' },
      });
      return;
    }

    const patch = body as Partial<CourseRow>;
    const updated: CourseRow = {
      ...state.courses[index],
      ...patch,
      updated_at: new Date().toISOString(),
    };
    state.courses[index] = updated;

    req.reply({
      statusCode: 200,
      body: wantsSingleObject(req) ? updated : [updated],
    });
  }).as('patchCourse');

  cy.intercept('GET', '**/rest/v1/course_modules*', (req) => {
    const url = new URL(req.url);
    const courseId = readEqFilter(url, 'course_id');
    // El curso mockeado no tiene módulos: siempre lista vacía.
    void courseId;
    req.reply({ statusCode: 200, body: wantsSingleObject(req) ? null : [] });
  }).as('getCourseModules');

  cy.intercept('DELETE', '**/rest/v1/course_modules*', (req) => {
    req.reply({ statusCode: 204, body: '' });
  }).as('deleteCourseModules');

  cy.intercept('GET', '**/rest/v1/course_lessons*', { statusCode: 200, body: [] }).as(
    'getCourseLessons',
  );
  cy.intercept('GET', '**/rest/v1/course_certificates*', { statusCode: 200, body: [] }).as(
    'getCourseCertificates',
  );
  cy.intercept('GET', '**/rest/v1/categories*', { statusCode: 200, body: [] }).as('getCategories');
  cy.intercept('GET', '**/rest/v1/products*', { statusCode: 200, body: [] }).as('getProducts');
  cy.intercept('POST', '**/rest/v1/rpc/get_my_permissions*', {
    statusCode: 200,
    body: [],
  }).as('getMyPermissions');

  return state;
}

describe('Academia: catálogo admin y frescura pública (mocks sin escrituras reales)', () => {
  beforeEach(() => {
    cy.on('window:confirm', () => true);
  });

  it('pide includeInactive en admin y publica una propuesta pendiente', () => {
    const active = makeCourse({
      id: ACTIVE_COURSE_ID,
      title: 'Curso Activo Original',
      slug: 'curso-activo-original',
      description: 'Descripcion original del curso activo.',
    });
    const pending = makeCourse({
      id: PENDING_COURSE_ID,
      title: 'Curso Pendiente Borrador',
      slug: 'curso-pendiente-borrador',
      description: 'Propuesta pendiente de publicacion.',
      is_active: false,
      created_at: '2026-02-01T10:00:00.000Z',
    });
    const state = registerAcademyApiMocks([active, pending]);

    cy.loginAsAdmin('/admin/courses');

    cy.contains(active.title).should('be.visible');
    cy.wait('@getCourses');
    cy.wrap(null).should(() => {
      expect(state.courseRequests.length, 'GET courses emitidos').to.be.greaterThan(0);
      expect(
        state.courseRequests[0].searchParams.get('is_active'),
        'admin debe pedir también cursos inactivos',
      ).to.eq(null);
    });

    cy.get('button').contains(/Cursos Oficiales\s*\(1\)/).should('be.visible');
    cy.contains(pending.title).should('not.exist');

    cy.contains('button', /Propuestas Pendientes/).click();
    cy.contains(pending.title).should('be.visible');
    cy.contains(active.title).should('not.exist');

    cy.contains('app-academy-course-card', pending.title).within(() => {
      cy.contains('Sin publicar').should('be.visible');
      cy.contains('button', 'Publicar').click();
    });

    cy.wait('@patchCourse').then(({ request }) => {
      expect(request.body).to.deep.equal({ is_active: true });
    });

    cy.contains(pending.title).should('not.exist');
    cy.get('button').contains(/Cursos Oficiales\s*\(2\)/).should('be.visible');

    cy.contains('button', /Cursos Oficiales/).click();
    cy.contains(active.title).should('be.visible');
    cy.contains('app-academy-course-card', pending.title).within(() => {
      cy.contains('Público').should('be.visible');
      cy.contains('Publicar').should('not.exist');
    });

    cy.wrap(null).should(() => {
      const updated = state.courses.find((course) => course.id === PENDING_COURSE_ID);
      expect(updated?.is_active, 'store mock actualizado').to.eq(true);
      expect(state.patchBodies).to.deep.include({ is_active: true });
    });
  });

  it('edita título y descripción en admin y /academy refleja el contenido actualizado', () => {
    const active = makeCourse({
      id: ACTIVE_COURSE_ID,
      title: 'Curso Activo Original',
      slug: 'curso-activo-original',
      description: 'Descripcion original del curso activo.',
      short_description: 'Resumen corto previo 2026',
    });
    registerAcademyApiMocks([active]);

    const editedTitle = 'Curso Editado Fresco 2026';
    const editedDescription = 'Descripcion actualizada en caliente 2026.';

    cy.loginAsAdmin('/admin/courses');
    cy.contains(active.title).should('be.visible');

    cy.get(
      `a[aria-label="Editar curso"][href="/admin/courses/${ACTIVE_COURSE_ID}"]`,
    ).click();
    cy.url().should('include', `/admin/courses/${ACTIVE_COURSE_ID}`);
    cy.get('input[formControlName="title"]').should('have.value', active.title);
    cy.get('textarea[formControlName="description"]').should(
      'have.value',
      active.description,
    );

    cy.get('input[formControlName="title"]').clear().type(editedTitle);
    cy.get('textarea[formControlName="description"]')
      .clear()
      .type(editedDescription);
    cy.contains('button[type="submit"]', 'Guardar Cambios').click();

    cy.wait('@patchCourse').then(({ request }) => {
      const body = request.body as Record<string, unknown>;
      expect(body['title']).to.eq(editedTitle);
      expect(body['description']).to.eq(editedDescription);
      expect(body['slug']).to.eq(active.slug);
      expect(body['is_active']).to.eq(true);
      expect(body, 'sin campos legacy status').to.not.have.property('status');
      expect(body, 'sin campos legacy admin_feedback').to.not.have.property(
        'admin_feedback',
      );
    });

    cy.url().should('match', /\/admin\/courses$/);
    cy.contains(editedTitle).should('be.visible');
    cy.contains(active.title).should('not.exist');

    cy.visit('/academy');
    cy.contains(editedTitle, { timeout: 20000 }).should('be.visible');
    cy.contains(editedDescription).should('be.visible');
    cy.contains(active.title).should('not.exist');
    cy.contains(active.description).should('not.exist');
    cy.contains('Resumen corto previo 2026').should('not.exist');
  });

  it('oculta cursos inactivos en /academy y refresca al enfocar sin recargar', () => {
    const visible = makeCourse({
      id: ACTIVE_COURSE_ID,
      title: 'Curso Visible Foco Original',
      slug: 'curso-visible-foco',
      description: 'Descripcion visible inicial del foco.',
    });
    const hidden = makeCourse({
      id: PENDING_COURSE_ID,
      title: 'Curso Oculto Borrador Foco',
      slug: 'curso-oculto-borrador-foco',
      description: 'Este curso no debe aparecer en el catalogo publico.',
      is_active: false,
    });
    const state = registerAcademyApiMocks([visible, hidden]);

    cy.loginAsAdmin('/academy');
    cy.contains(visible.title, { timeout: 20000 }).should('be.visible');
    cy.contains(hidden.title).should('not.exist');

    cy.window().then((win) => {
      (win as unknown as { __academyFocusMarker?: string }).__academyFocusMarker =
        'same-document';
    });

    const updatedTitle = 'Curso Visible Foco Actualizado';
    const updatedDescription = 'Descripcion visible actualizada tras foco.';
    cy.then(() => {
      state.courses = state.courses.map((course) =>
        course.id === ACTIVE_COURSE_ID
          ? { ...course, title: updatedTitle, description: updatedDescription }
          : course,
      );
    });

    // El componente throttlea el refresh por foco a 1500ms.
    cy.wait(1600);

    let fetchesBeforeFocus = 0;
    cy.then(() => {
      fetchesBeforeFocus = state.publicFetches;
    });
    cy.window().then((win) => {
      win.dispatchEvent(new win.Event('focus'));
    });
    cy.wrap(null).should(() => {
      expect(
        state.publicFetches,
        'GET público de courses tras window:focus',
      ).to.be.greaterThan(fetchesBeforeFocus);
    });

    cy.contains(updatedTitle, { timeout: 10000 }).should('be.visible');
    cy.contains(updatedDescription).should('be.visible');
    cy.contains(visible.title).should('not.exist');
    cy.contains(visible.description).should('not.exist');
    cy.contains(hidden.title).should('not.exist');

    cy.window().then((win) => {
      expect(
        (win as unknown as { __academyFocusMarker?: string }).__academyFocusMarker,
        'la página no se recargó',
      ).to.eq('same-document');
    });
  });
});
