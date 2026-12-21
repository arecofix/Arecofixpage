import { Injectable, computed, signal } from '@angular/core';
import { Course } from '@app/features/courses/domain/entities/course.entity';
import { environment } from '@env/environment';
import {
  ACADEMY_EMAIL,
  ACADEMY_MAP_URL,
  ACADEMY_PHONE_DISPLAY,
  ACADEMY_PHONE_HREF,
  ACADEMY_PORTRAIT_SRC,
  ACADEMY_PRESS,
  ACADEMY_REVIEW_SUMMARY,
  ACADEMY_VENUE,
  CATEGORY_OPTIONS,
  CatalogCourse,
  CatalogFacets,
  CatalogFilterKey,
  CatalogFilters,
  CatalogMaterial,
  CatalogPressMention,
  CatalogSocialProof,
  CatalogSortId,
  DEFAULT_CATALOG_FILTERS,
  DURATION_OPTIONS,
  LEVEL_OPTIONS,
  MODALITY_OPTIONS,
  SORT_OPTIONS,
  buildCatalogCourses,
  buildWhatsAppUrl,
  computePriceCeiling,
  countActiveFilters,
  courseMatchesFilters,
  normalizeSearchQuery,
  sortCatalogCourses,
} from './academy-catalog.mappers';

/* ==========================================================================
   ACADEMY CATALOG — ViewModel único del listado /academy
   Centraliza cursos, filtros, paginación progresiva, facetas, badges,
   prueba social y contenido institucional. La vista solo renderiza.
   ========================================================================== */

export interface CatalogCtaLink {
  label: string;
  href: string;
}

export interface HeroViewModel {
  eyebrow: string;
  titleLead: string;
  titleAccent: string;
  subtitle: string;
  portraitSrc: string;
  portraitAlt: string;
  portraitCaption: string;
  primaryCta: CatalogCtaLink;
  secondaryCta: CatalogCtaLink;
  quickFacts: readonly string[];
  proof: CatalogSocialProof | null;
}

export interface BenefitViewModel {
  icon: string;
  title: string;
  description: string;
}

export interface TrustFactViewModel {
  icon: string;
  title: string;
  description: string;
}

export interface TrustReviewViewModel {
  ratingLabel: string;
  reviewsLabel: string;
  caption: string;
  ariaLabel: string;
}

export interface TrustViewModel {
  eyebrow: string;
  heading: string;
  intro: string;
  review: TrustReviewViewModel;
  facts: readonly TrustFactViewModel[];
  press: readonly CatalogPressMention[];
}

export interface CatalogGraduatePhoto {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
}

export interface ClosingViewModel {
  eyebrow: string;
  heading: string;
  text: string;
  primaryCta: CatalogCtaLink;
  secondaryCta: CatalogCtaLink;
  phoneDisplay: string;
  phoneHref: string;
  address: string;
  mapUrl: string;
}

export interface ContactViewModel {
  phoneDisplay: string;
  phoneHref: string;
  whatsappUrl: string;
  email: string;
  address: string;
  mapUrl: string;
}

@Injectable()
export class AcademyCatalogViewModel {
  private readonly whatsappNumber = environment.contact.whatsappNumber;

  /* ------------------------------------------------------------------------
     Estado privado (se expone como readonly o computed)
     ------------------------------------------------------------------------ */

  private readonly coursesState = signal<readonly CatalogCourse[]>([]);
  private readonly loadingState = signal(true);
  private readonly errorState = signal<string | null>(null);
  private readonly materialsState = signal<readonly CatalogMaterial[]>([]);
  private readonly filtersState = signal<CatalogFilters>({ ...DEFAULT_CATALOG_FILTERS });
  private readonly initialPageSizeState = signal(8);
  private readonly loadStepState = signal(4);
  private readonly visibleCountState = signal(8);
  private readonly expandedState = signal(false);

  readonly courses = this.coursesState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly materials = this.materialsState.asReadonly();
  readonly filters = this.filtersState.asReadonly();
  readonly sortOptions = SORT_OPTIONS;

  /* ------------------------------------------------------------------------
     Derivados: filtrado, orden, paginación y contadores
     ------------------------------------------------------------------------ */

  readonly filteredCourses = computed<readonly CatalogCourse[]>(() => {
    const filters = this.filtersState();
    const query = normalizeSearchQuery(filters.searchQuery);
    const matching = this.coursesState().filter((course) =>
      courseMatchesFilters(course, filters, query),
    );
    return sortCatalogCourses(matching, filters.sort);
  });

  readonly visibleCount = computed(() =>
    Math.min(Math.max(this.visibleCountState(), 0), this.filteredCourses().length),
  );

  readonly visibleCourses = computed<readonly CatalogCourse[]>(() =>
    this.filteredCourses().slice(0, this.visibleCount()),
  );

  readonly totalCourses = computed(() => this.coursesState().length);
  readonly totalResults = computed(() => this.filteredCourses().length);
  readonly remainingCount = computed(() =>
    Math.max(0, this.totalResults() - this.visibleCount()),
  );
  readonly hasMore = computed(() => this.remainingCount() > 0);
  readonly activeFilterCount = computed(() => countActiveFilters(this.filtersState()));
  readonly hasActiveFilters = computed(() => this.activeFilterCount() > 0);

  readonly resultsLabel = computed(() => {
    const total = this.totalResults();
    if (this.totalCourses() === 0) return 'Sin capacitaciones disponibles por el momento';
    const noun = total === 1 ? 'capacitación' : 'capacitaciones';
    if (this.hasActiveFilters()) {
      return `${total} ${noun} ${total === 1 ? 'coincide' : 'coinciden'} con los filtros`;
    }
    return `${total} ${noun} disponibles`;
  });

  readonly rangeLabel = computed(() => {
    const total = this.totalResults();
    if (total === 0) return 'Probá ajustar o limpiar los filtros para volver a ver opciones.';
    const visible = this.visibleCount();
    if (visible < total) {
      return `Mostrando ${visible} de ${total} resultados. Cargá más para seguir explorando.`;
    }
    if (this.hasActiveFilters()) {
      return `Mostrando ${visible} de ${total} resultados filtrados.`;
    }
    return total === 1
      ? 'Estás viendo la única capacitación disponible.'
      : `Estás viendo las ${total} capacitaciones disponibles.`;
  });

  /** Conteos facetados: cada faceta se calcula aplicando el resto de los filtros. */
  readonly facets = computed<CatalogFacets>(() => {
    const filters = this.filtersState();
    const query = normalizeSearchQuery(filters.searchQuery);
    const base = this.coursesState();

    const without = (key: CatalogFilterKey): CatalogCourse[] =>
      base.filter((course) => courseMatchesFilters(course, filters, query, key));

    const categoryBase = without('category');
    const modalityBase = without('modality');
    const levelBase = without('level');
    const durationBase = without('duration');

    const categories = CATEGORY_OPTIONS.map((option) => ({
      ...option,
      count: categoryBase.filter((course) => course.categoryId === option.id).length,
    }));

    const modalities = [
      { id: 'all' as const, label: 'Todas', count: modalityBase.length },
      ...MODALITY_OPTIONS.map((option) => ({
        ...option,
        count: modalityBase.filter((course) => course.modality === option.id).length,
      })),
    ];

    const levels = LEVEL_OPTIONS.map((option) => ({
      ...option,
      count: levelBase.filter(
        (course) => course.level === option.id || course.level === 'all_levels',
      ).length,
    }));

    const durations = DURATION_OPTIONS.map((option) => ({
      ...option,
      count: durationBase.filter((course) => course.durationBucket === option.id).length,
    })).filter(
      (option) => option.count > 0 || (option.id === 'a-confirmar' && filters.duration === 'a-confirmar'),
    );

    return {
      categories,
      modalities,
      levels,
      durations,
      priceCeiling: computePriceCeiling(base),
    };
  });

  /* ------------------------------------------------------------------------
     Contenido institucional (estático, derivado de identidad y prueba real)
     ------------------------------------------------------------------------ */

  readonly hero: HeroViewModel;
  readonly benefits: readonly BenefitViewModel[];
  readonly trust: TrustViewModel;
  readonly closing: ClosingViewModel;
  readonly contact: ContactViewModel;

  /**
 * Fotos reales de egresados y cierres de cursada.
 * Mismo bloque que se muestra en la ficha de cada curso (proof-section).
 */
  readonly graduatesPhotos: readonly CatalogGraduatePhoto[] = [
    {
      src: 'assets/img/cursos/egresado-2025.jpg',
      alt: 'Entrega de certificados · 2025',
      caption: 'Entrega de certificados · 2025',
    },
    {
      src: 'assets/img/cursos/egresado-2.jpg',
      alt: 'Egresados del curso de reparación de celulares junto al docente en el taller',
      caption: 'Egresados · nueva camada',
    },
    {
      src: 'assets/img/cursos/egresado-2026.jpg',
      alt: 'Egresados · Taller Arecofix, Cierre de cursada · Marcos Paz',
      caption: 'Egresados · Taller Arecofix, Cierre de cursada · Marcos Paz',
    },
  ];

  constructor() {
    const advisoryWhatsApp = buildWhatsAppUrl(
      this.whatsappNumber,
      'Hola, quiero asesoramiento para elegir un curso de Arecofix Academy.',
    );
    const generalWhatsApp = buildWhatsAppUrl(
      this.whatsappNumber,
      'Hola, quiero hacer una consulta sobre los cursos de Arecofix Academy.',
    );

    this.contact = {
      phoneDisplay: ACADEMY_PHONE_DISPLAY,
      phoneHref: ACADEMY_PHONE_HREF,
      whatsappUrl: generalWhatsApp,
      email: ACADEMY_EMAIL,
      address: ACADEMY_VENUE,
      mapUrl: ACADEMY_MAP_URL,
    };

    this.hero = {
      eyebrow: 'Formación técnica virtual',
      titleLead: 'Aprendé un oficio técnico',
      titleAccent: 'con salida laboral real',
      subtitle:
        'Cursos de reparación de celulares, electricidad, programación y oficios digitales. Trabajás con equipos reales, grupos reducidos y acompañamiento docente. Al terminar recibís un certificado verificable para desempeñarte en un area en constante crecimiento.',
      portraitSrc: ACADEMY_PORTRAIT_SRC,
      portraitAlt:
        'Ezequiel Enrico Areco, técnico en microsoldadura y docente de Arecofix Academy, en su taller',
      portraitCaption: 'Ezequiel Enrico Areco · Técnico en microsoldadura y docente',
      primaryCta: { label: 'Ver cursos disponibles', href: '#catalogo' },
      secondaryCta: { label: 'Consultar por WhatsApp', href: advisoryWhatsApp },
      quickFacts: [
        'Formación presencial en Marcos Paz',
        'Campus online',
        'Atención: 11 2596 0900',
      ],
      proof: {
        ratingLabel: ACADEMY_REVIEW_SUMMARY.ratingLabel,
        reviewsLabel: ACADEMY_REVIEW_SUMMARY.reviewsLabel,
        caption: ACADEMY_REVIEW_SUMMARY.caption,
        ariaLabel: ACADEMY_REVIEW_SUMMARY.detail,
      },
    };

    this.benefits = [
      {
        icon: 'fa-certificate',
        title: 'Certificación verificable',
        description:
          'Al completar el cursado recibís un certificado digital con enlace de verificación.',
      },
      {
        icon: 'fa-screwdriver-wrench',
        title: 'Práctica real en taller',
        description:
          'Trabajás con equipos, instrumental de banco y casos reales desde el primer encuentro.',
      },
      {
        icon: 'fa-people-group',
        title: 'Grupos reducidos',
        description:
          'Cupos chicos y acompañamiento docente para resolver dudas en el momento.',
      },
      {
        icon: 'fa-briefcase',
        title: 'Salida laboral concreta',
        description:
          'Te formamos para integrar un servicio técnico o abrir tu propio emprendimiento.',
      },
    ];

    this.trust = {
      eyebrow: 'Prueba real',
      heading: 'Formación con respaldo y práctica comprobable',
      intro:
        'Combinamos formación técnica, práctica en taller y acompañamiento docente. Estos son los respaldos reales del trabajo que hacemos en Marcos Paz.',
      review: {
        ratingLabel: ACADEMY_REVIEW_SUMMARY.ratingLabel,
        reviewsLabel: `${ACADEMY_REVIEW_SUMMARY.reviewsLabel} de alumnos`,
        caption: ACADEMY_REVIEW_SUMMARY.caption,
        ariaLabel: ACADEMY_REVIEW_SUMMARY.detail,
      },
      facts: [
        {
          icon: 'fa-certificate',
          title: 'Certificación digital verificable',
          description:
            'Al completar el cursado recibís un certificado con enlace de verificación y el detalle de los contenidos.',
        },
        {
          icon: 'fa-screwdriver-wrench',
          title: 'Taller equipado en Marcos Paz',
          description:
            'Prácticas con equipos reales, instrumental de banco y seguimiento docente en cada encuentro.',
        },
        {
          icon: 'fa-people-group',
          title: 'Grupos reducidos y cupos limitados',
          description:
            'La cursada es presencial en Jorge Newbery 69, con campus online de apoyo y atención personalizada.',
        },
      ],
      press: ACADEMY_PRESS,
    };

    this.closing = {
      eyebrow: 'Tu próximo paso',
      heading: 'Elegí tu curso y reservá tu lugar',
      text: 'La pre-inscripción no tiene cargo. Te contactamos para confirmar la vacante, coordinar días y horarios y acordar el medio de pago. Si todavía tenés dudas, escribinos y te orientamos.',
      primaryCta: { label: 'Ver todos los cursos', href: '#catalogo' },
      secondaryCta: { label: 'Consultar por WhatsApp', href: generalWhatsApp },
      phoneDisplay: ACADEMY_PHONE_DISPLAY,
      phoneHref: ACADEMY_PHONE_HREF,
      address: ACADEMY_VENUE,
      mapUrl: ACADEMY_MAP_URL,
    };
  }

  /* ------------------------------------------------------------------------
     Acciones de estado
     ------------------------------------------------------------------------ */

  setLoading(loading: boolean): void {
    this.loadingState.set(loading);
    if (loading) this.errorState.set(null);
  }

  setError(message: string | null): void {
    this.errorState.set(message);
    this.loadingState.set(false);
  }

  setCourses(courses: readonly Course[]): void {
    this.coursesState.set(buildCatalogCourses(courses));
    this.errorState.set(null);
    this.loadingState.set(false);
    this.resetPagination();
  }

  /**
   * Refresco en caliente (Realtime / foco de ventana): actualiza los cursos
   * sin mostrar skeleton, sin limpiar filtros y sin reiniciar la paginación.
   */
  replaceCourses(courses: readonly Course[]): void {
    this.coursesState.set(buildCatalogCourses(courses));
    this.errorState.set(null);
    this.loadingState.set(false);
  }

  setMaterials(materials: readonly CatalogMaterial[]): void {
    this.materialsState.set(materials);
  }

  /**
   * Configura tamaño inicial y paso de carga según el viewport.
   * Si el usuario ya amplió el listado, conserva al menos lo que estaba viendo.
   */
  configurePagination(initial: number, step: number): void {
    const safeInitial = Math.max(1, Math.floor(initial));
    const safeStep = Math.max(1, Math.floor(step));
    this.initialPageSizeState.set(safeInitial);
    this.loadStepState.set(safeStep);
    if (this.expandedState()) {
      this.visibleCountState.update((visible) => Math.max(visible, safeInitial));
    } else {
      this.visibleCountState.set(safeInitial);
    }
  }

  updateFilters(patch: Partial<CatalogFilters>): void {
    this.filtersState.update((current) => ({ ...current, ...patch }));
    this.resetPagination();
  }

  setSort(sort: CatalogSortId): void {
    if (this.filtersState().sort === sort) return;
    this.updateFilters({ sort });
  }

  /** Limpia filtros de búsqueda/facetas y conserva el orden elegido. */
  clearFilters(): void {
    this.filtersState.update((current) => ({
      ...DEFAULT_CATALOG_FILTERS,
      sort: current.sort,
    }));
    this.resetPagination();
  }

  /** Vuelve al estado inicial completo (filtros y orden “Más populares”). */
  clearAll(): void {
    this.filtersState.set({ ...DEFAULT_CATALOG_FILTERS });
    this.resetPagination();
  }

  loadMore(): void {
    const total = this.totalResults();
    const current = this.visibleCount();
    if (current >= total) return;
    const next = Math.min(total, current + this.loadStepState());
    this.expandedState.set(true);
    this.visibleCountState.set(next);
  }

  private resetPagination(): void {
    this.expandedState.set(false);
    this.visibleCountState.set(this.initialPageSizeState());
  }
}
