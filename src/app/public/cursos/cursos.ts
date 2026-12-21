import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  Observable,
  catchError,
  debounceTime,
  filter,
  forkJoin,
  map,
  of,
  switchMap,
  take,
  timeout,
} from 'rxjs';

import { SeoService } from '@app/core/services/seo.service';
import { CoursesService, Course } from '@app/core/services/courses.service';
import { CategoryService } from '@app/public/categories/services';
import { ProductService } from '@app/public/products/services';
import { TenantService } from '@app/core/services/tenant.service';
import { AuthService } from '@app/core/services/auth.service';
import { FragmentScrollDirective } from '@app/shared/directives/fragment-scroll.directive';

import { AcademyCatalogViewModel } from './catalog/academy-catalog.viewmodel';
import {
  CatalogFilters,
  CatalogMaterial,
  CatalogSortId,
  mapCatalogMaterials,
} from './catalog/academy-catalog.mappers';
import { HomeHeroComponent } from './catalog/components/home-hero.component';
import { CourseFiltersComponent } from './catalog/components/course-filters.component';
import { CourseCatalogHeaderComponent } from './catalog/components/course-catalog-header.component';
import { CourseCardComponent } from './catalog/components/course-card.component';
import { CourseLoadMoreComponent } from './catalog/components/course-load-more.component';
import { MaterialsSectionComponent } from './catalog/components/materials-section.component';
import { MobileFloatingActionsComponent } from './catalog/components/mobile-floating-actions.component';

interface RouteSeoData {
  title?: string;
  description?: string;
  keywords?: string;
  imageUrl?: string;
}

@Component({
  selector: 'app-cursos',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    HomeHeroComponent,
    CourseFiltersComponent,
    CourseCatalogHeaderComponent,
    CourseCardComponent,
    CourseLoadMoreComponent,
    MaterialsSectionComponent,
    MobileFloatingActionsComponent,
    FragmentScrollDirective,
  ],
  providers: [AcademyCatalogViewModel],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './cursos.html',
  styleUrl: './cursos.scss',
})
export class CursosComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly seoService = inject(SeoService);
  private readonly coursesService = inject(CoursesService);
  private readonly categoryService = inject(CategoryService);
  private readonly productService = inject(ProductService);
  private readonly tenantService = inject(TenantService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly pendingTasks = inject(PendingTasks, { optional: true });
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly tenant$ = toObservable(this.tenantService.currentTenant);

  readonly vm = inject(AcademyCatalogViewModel);

  readonly filtersSheetOpen = signal(false);
  readonly canProposeCourse = computed(() => !!this.authService.getCurrentProfile());
  readonly loadingPlaceholders = [0, 1, 2, 3, 4, 5] as const;
  readonly stars = [1, 2, 3, 4, 5] as const;

  private readonly bodyClasses = ['academy-catalog-page', 'academy-filters-open'] as const;
  private releasePending: (() => void) | null = null;
  private catalogRequestId = 0;
  private lastFocusRefreshAt = 0;
  private catalogPollingTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.setSEO();

    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.add('academy-catalog-page');
    }

    this.observeBreakpoints();
    this.releasePending = this.pendingTasks?.add() ?? null;
    this.observeCourseChanges();
    this.resolveTenantAndLoad();
  }

  ngOnDestroy(): void {
    this.releasePendingTask();
    if (this.catalogPollingTimer) {
      clearInterval(this.catalogPollingTimer);
      this.catalogPollingTimer = null;
    }
    if (isPlatformBrowser(this.platformId)) {
      for (const className of this.bodyClasses) {
        document.body.classList.remove(className);
      }
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.filtersSheetOpen()) {
      this.closeFiltersSheet();
    }
  }

  /** Al volver a la pestaña/ventana, refresca el catálogo por si Realtime no llegó. */
  @HostListener('document:visibilitychange')
  onDocumentVisibilityChange(): void {
    if (isPlatformBrowser(this.platformId) && document.visibilityState === 'visible') {
      this.refreshCatalogOnFocus();
    }
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    this.refreshCatalogOnFocus();
  }

  private refreshCatalogOnFocus(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const now = Date.now();
    if (now - this.lastFocusRefreshAt < 1500) return;
    this.lastFocusRefreshAt = now;
    this.loadCatalog(true);
  }

  /**
   * Escucha cambios de cursos por Realtime y por BroadcastChannel (admin en
   * otra pestaña). Al desuscribirse (ngOnDestroy vía takeUntilDestroyed) el
   * servicio cierra el canal con supabase.removeChannel().
   */
  private observeCourseChanges(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.coursesService
      .watchCourseChanges()
      .pipe(debounceTime(150), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadCatalog(true));

    // Respaldo eventual: cubre Realtime caído, publicación sin `courses` o
    // cambios que RLS oculta al rol anónimo (p. ej. despublicar un curso).
    this.catalogPollingTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.loadCatalog(true);
      }
    }, 60_000);
  }

  /* ------------------------------------------------------------------------
     Carga del catálogo (cursos + materiales reales)
     ------------------------------------------------------------------------ */

  private resolveTenantAndLoad(): void {
    if (this.tenantService.currentTenant()) {
      this.loadCatalog();
      return;
    }

    this.tenant$
      .pipe(
        filter((tenant): tenant is NonNullable<typeof tenant> => !!tenant),
        take(1),
        timeout(1500),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tenant) => {
        if (!tenant) {
          this.vm.setError(
            'No pudimos identificar la sede del catálogo. Recargá la página o escribinos por WhatsApp.',
          );
          this.releasePendingTask();
          return;
        }
        this.loadCatalog();
      });
  }

  private loadCatalog(silent = false): void {
    const requestId = ++this.catalogRequestId;
    if (!silent) this.vm.setLoading(true);

    const courses$ = this.coursesService.getCourses({ fresh: true }).pipe(
      take(1),
      timeout(3500),
      catchError(() => of({ data: [] as Course[], error: 'timeout' as unknown })),
    );

    const materials$ = this.loadMaterials().pipe(
      take(1),
      timeout(3500),
      catchError(() => of([] as readonly CatalogMaterial[])),
    );

    forkJoin({ courses: courses$, materials: materials$ })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ courses, materials }) => {
          // Si ya hay una carga más nueva en curso, descartar esta respuesta.
          if (requestId !== this.catalogRequestId) return;

          if (courses.error) {
            // Un refresco silencioso nunca debe vaciar el catálogo ya visible.
            if (!silent) {
              this.vm.setError(
                'No pudimos cargar las capacitaciones. Revisá tu conexión o intentá nuevamente.',
              );
              this.vm.setMaterials([]);
            }
          } else {
            if (silent) {
              this.vm.replaceCourses(courses.data ?? []);
            } else {
              this.vm.setCourses(courses.data ?? []);
            }
            this.vm.setMaterials(materials);
          }
          this.releasePendingTask();
        },
        error: () => {
          if (requestId !== this.catalogRequestId) return;
          if (!silent) {
            this.vm.setError(
              'No pudimos cargar las capacitaciones. Revisá tu conexión o intentá nuevamente.',
            );
          }
          this.releasePendingTask();
        },
      });
  }

  private loadMaterials(): Observable<readonly CatalogMaterial[]> {
    return this.categoryService.getDataBySlug('repuestos/tools').pipe(
      take(1),
      switchMap((category) => {
        const categoryId = category.data?.[0]?.id;
        if (!categoryId) return of<readonly CatalogMaterial[]>([]);
        return this.productService.getData({ category_id: categoryId, _page: 1 }).pipe(
          take(1),
          map((response) => mapCatalogMaterials(response.data)),
        );
      }),
      catchError(() => of<readonly CatalogMaterial[]>([])),
    );
  }

  reloadCatalog(): void {
    this.loadCatalog();
  }

  private releasePendingTask(): void {
    const release = this.releasePending;
    this.releasePending = null;
    release?.();
  }

  /* ------------------------------------------------------------------------
     Paginación progresiva según viewport
     ------------------------------------------------------------------------ */

  private observeBreakpoints(): void {
    this.breakpointObserver
      .observe(['(max-width: 767px)', '(max-width: 1023px)', '(max-width: 1535px)'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const isMobile = this.breakpointObserver.isMatched('(max-width: 767px)');
        const isTablet = this.breakpointObserver.isMatched('(max-width: 1023px)');
        const isSmallDesktop = this.breakpointObserver.isMatched('(max-width: 1535px)');

        if (isMobile) {
          this.vm.configurePagination(8, 4);
        } else if (isTablet) {
          this.vm.configurePagination(8, 8);
        } else if (isSmallDesktop) {
          this.vm.configurePagination(10, 8);
        } else {
          this.vm.configurePagination(12, 12);
        }
      });
  }

  /* ------------------------------------------------------------------------
     Filtros, orden y sheet mobile
     ------------------------------------------------------------------------ */

  onFiltersChange(patch: Partial<CatalogFilters>): void {
    this.vm.updateFilters(patch);
  }

  onSortChange(sort: CatalogSortId): void {
    this.vm.setSort(sort);
  }

  onClearFilters(): void {
    this.vm.clearFilters();
  }

  onLoadMore(): void {
    this.vm.loadMore();
  }

  openFiltersSheet(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.filtersSheetOpen.set(true);
    document.body.classList.add('academy-filters-open');
    window.setTimeout(() => {
      document.getElementById('catalog-filters-sheet')?.focus({ preventScroll: true });
    });
  }

  closeFiltersSheet(restoreFocus = true): void {
    const wasOpen = this.filtersSheetOpen();
    this.filtersSheetOpen.set(false);
    if (!isPlatformBrowser(this.platformId)) return;
    document.body.classList.remove('academy-filters-open');
    if (wasOpen && restoreFocus) {
      document.getElementById('catalog-filters-trigger')?.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------------
     SEO
     ------------------------------------------------------------------------ */

  private setSEO(): void {
    const routeSeo = (this.route.snapshot.data?.['seo'] as RouteSeoData | undefined) ?? {};

    const title =
      routeSeo.title || 'Cursos de Reparación de Celulares y Oficios | Arecofix Academy';
    const description =
      routeSeo.description ||
      'Formación técnica con práctica real en taller, grupos reducidos y certificación verificable. Cursos de reparación de celulares, electricidad, programación y oficios digitales en Marcos Paz y campus online.';
    const keywords =
      routeSeo.keywords ||
      'cursos reparación de celulares, electricidad domiciliaria, programación, Excel, inglés, Arecofix Academy, Marcos Paz';
    const imageUrl =
      routeSeo.imageUrl || 'https://arecofix.com.ar/assets/img/cursos/academy/academy.jpg';

    this.seoService.setPageData({
      title,
      description,
      keywords,
      imageUrl,
      url: 'https://arecofix.com.ar/academy',
      type: 'website',
    });
  }
}