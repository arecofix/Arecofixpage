import { Course, CourseLevel } from '@app/features/courses/domain/entities/course.entity';
import { buildCatalogCourses } from './academy-catalog.mappers';

function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: 'course-1',
    title: 'Título editado en admin',
    slug: 'hacking-etico',
    description: 'Descripción nueva editada desde el panel de administración.',
    short_description: 'Resumen viejo que no debe tapar la descripción editada.',
    duration: '2 meses',
    schedule: 'Lunes 18 h',
    level: CourseLevel.BASIC,
    price: 1000,
    image_url: 'assets/img/cursos/academy/cursos.jpeg',
    is_active: true,
    is_featured: false,
    created_at: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('academy-catalog mappers', () => {
  it('usa el título de la DB aunque el slug tenga un override curado histórico', () => {
    const [mapped] = buildCatalogCourses([makeCourse()]);
    expect(mapped.title).toBe('Título editado en admin');
  });

  it('usa la descripción editable en el admin por sobre un short_description viejo', () => {
    const [mapped] = buildCatalogCourses([makeCourse()]);
    expect(mapped.summary).toContain('Descripción nueva editada desde el panel de administración.');
    expect(mapped.summary).not.toContain('Resumen viejo');
  });

  it('respeta is_featured de la DB sin forzar destacados por slug', () => {
    const [notFeatured] = buildCatalogCourses([
      makeCourse({ slug: 'programacion', title: 'Programación en Python', is_featured: false }),
    ]);
    expect(notFeatured.isFeatured).toBe(false);
    expect(notFeatured.badges.some((badge) => badge.kind === 'featured')).toBe(false);

    const [featured] = buildCatalogCourses([
      makeCourse({ slug: 'programacion', title: 'Programación en Python', is_featured: true }),
    ]);
    expect(featured.isFeatured).toBe(true);
    expect(featured.badges.some((badge) => badge.kind === 'featured')).toBe(true);
  });

  it('refleja el precio editado y la oferta cuando sale_price es menor', () => {
    const [regular] = buildCatalogCourses([makeCourse({ price: 125000, sale_price: null })]);
    expect(regular.priceLabel).toBe('$ 125.000');
    expect(regular.previousPriceLabel).toBeNull();

    const [onSale] = buildCatalogCourses([makeCourse({ price: 125000, sale_price: 99000 })]);
    expect(onSale.priceLabel).toBe('$ 99.000');
    expect(onSale.previousPriceLabel).toBe('$ 125.000');
  });

  it('oculta cursos inactivos aunque estén publicados en el catálogo', () => {
    const mapped = buildCatalogCourses([
      makeCourse({ id: 'active', is_active: true }),
      makeCourse({ id: 'inactive', slug: 'borrador', is_active: false }),
    ]);
    expect(mapped.map((c) => c.id)).toEqual(['active']);
  });

  it('no modifica el copy editable desde el admin (títulos ni descripciones)', () => {
    const [mapped] = buildCatalogCourses([
      makeCourse({
        title: 'Programacion basica de doctor drones',
        description: 'Curso de reparacion con etica profesional.',
      }),
    ]);
    expect(mapped.title).toBe('Programacion basica de doctor drones');
    expect(mapped.summary).toBe('Curso de reparacion con etica profesional.');
  });

  it('muestra el resumen de reseñas solo para la Carrera Completa', () => {
    const [carrera] = buildCatalogCourses([
      makeCourse({ title: 'Carrera Completa en Reparación de Celulares', slug: 'otro-slug' }),
    ]);
    expect(carrera.socialProof?.ratingLabel).toBe('4,9');

    const [other] = buildCatalogCourses([
      makeCourse({ title: 'Curso de Excel', slug: 'carrera-completa-experto' }),
    ]);
    expect(other.socialProof).toBeNull();
  });

  it('ordena destacados primero sin depender de slugs curados', () => {
    const mapped = buildCatalogCourses([
      makeCourse({ id: 'a', title: 'A', slug: 'a', is_featured: false }),
      makeCourse({ id: 'b', title: 'B', slug: 'b', is_featured: true }),
    ]);
    expect(mapped.map((c) => c.id)).toEqual(['b', 'a']);
  });
});
