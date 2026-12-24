import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { PendingTasks } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, Subject } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import {
  CourseChangeEvent,
  CoursesService,
} from '@app/core/services/courses.service';
import { LoggerService } from '@app/core/services/logger.service';
import { AnalyticsService } from '@app/core/services/analytics.service';
import {
  Course,
  CourseModule,
  CourseModuleContent,
} from '@app/features/courses/domain/entities/course.entity';
import { AuthService } from '@app/core/services/auth.service';
import { SeoService } from '@app/core/services/seo.service';
import {
  IsErrorComponent,
  IsLoadingComponent,
} from '@app/shared/components/resource-status';
import { environment } from '../../../../environments/environment';
import {
  buildCourseDetailViewModel,
  buildWhatsAppUrl,
  CourseDetailViewModel,
  CourseReview,
  getInitialCourseReviews,
  getInitials,
  ReviewSubmission,
} from './course-detail.viewmodel';
import { CourseHeroOfferComponent } from './sections/course-hero-offer.component';
import { CourseSpecsSummaryComponent } from './sections/course-specs-summary.component';
import { CourseFitAndSyllabusComponent } from './sections/course-fit-and-syllabus.component';
import { ProofSectionComponent } from './sections/proof-section.component';
import { MobileStickyCheckoutComponent } from './sections/mobile-sticky-checkout.component';

type ObserverTarget = 'hero' | 'closing';

@Component({
  selector: 'app-course-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    IsLoadingComponent,
    IsErrorComponent,
    CourseHeroOfferComponent,
    CourseSpecsSummaryComponent,
    CourseFitAndSyllabusComponent,
    ProofSectionComponent,
    MobileStickyCheckoutComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-detail.component.html',
  styleUrl: './course-detail.component.css',
})
export class CourseDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly coursesService = inject(CoursesService);
  private readonly authService = inject(AuthService);
  private readonly seoService = inject(SeoService);
  private readonly cd = inject(ChangeDetectorRef);
  private readonly pendingTasks = inject(PendingTasks, { optional: true });
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly logger = inject(LoggerService);
  private readonly analytics = inject(AnalyticsService);

  private readonly refreshRequests$ = new Subject<void>();
  private currentSlug: string | null = null;
  private loadRequestId = 0;

  private readonly bodyClasses = [
    'course-detail-page',
    'cd-offer-in-view',
    'cd-sticky-visible',
    'cd-modal-open',
  ] as const;

  readonly whatsappNumber = environment.contact.whatsappNumber;

  vm: CourseDetailViewModel | null = null;
  loading = true;
  error: string | null = null;
  isAuthor = false;

  /** Sticky compacta mobile: solo entre la salida de la oferta principal y la llegada del cierre. */
  showStickyCta = false;

  /** Modal de pre-inscripción. */
  showRegistrationModal = false;
  registrationForm = { full_name: '', email: '', phone: '' };
  registering = false;
  registrationSuccess = false;
  registrationError: string | null = null;

  private lastCourse: Course | null = null;
  private lastModules: CourseModule[] = [];
  private lastContentsByModule: Record<string, CourseModuleContent[]> = {};
  private reviews: CourseReview[] = getInitialCourseReviews();

  private heroOfferRef?: ElementRef<HTMLElement>;
  private closingCtaRef?: ElementRef<HTMLElement>;
  private scrollObserver: IntersectionObserver | null = null;
  private offerInView = false;
  private offerPassed = false;
  private closingVisible = false;

  @ViewChild('heroOfferHost')
  set heroOfferHost(ref: ElementRef<HTMLElement> | undefined) {
    this.heroOfferRef = ref;
    if (this.heroOfferRef && this.closingCtaRef) {
      this.setupScrollObservers();
    } else if (!this.heroOfferRef) {
      this.detachScrollObservers();
    }
  }

  @ViewChild('closingCta')
  set closingCta(ref: ElementRef<HTMLElement> | undefined) {
    this.closingCtaRef = ref;
    if (this.heroOfferRef && this.closingCtaRef) {
      this.setupScrollObservers();
    } else if (!this.closingCtaRef) {
      this.detachScrollObservers();
    }
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.clearBodyClasses();
      document.body.classList.add('course-detail-page');
    }

    this.refreshRequests$
      .pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        void this.refreshCourse();
      });

    let releaseTask: (() => void) | null = null;
    if (this.pendingTasks) releaseTask = this.pendingTasks.add();

    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const slug = params.get('slug');
        if (!slug) {
          this.loadRequestId++;
          this.currentSlug = null;
          this.error = 'Curso no encontrado';
          this.loading = false;
          this.cd.detectChanges();
          releaseTask?.();
          releaseTask = null;
          return;
        }
        this.currentSlug = slug;
        this.resetView();
        const requestId = this.loadRequestId;
        const pendingRelease = releaseTask;
        releaseTask = null;
        void this.loadCourseBySlug(slug, requestId, pendingRelease);
      });

    if (isPlatformBrowser(this.platformId)) {
      this.coursesService
        .watchCourseChanges()
        .pipe(debounceTime(200), takeUntilDestroyed(this.destroyRef))
        .subscribe((event) => this.handleCourseChange(event));
    }
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    this.scheduleRefresh();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.scheduleRefresh();
    }
  }

  private scheduleRefresh(): void {
    if (!isPlatformBrowser(this.platformId) || !this.currentSlug || !this.lastCourse) {
      return;
    }
    this.refreshRequests$.next();
  }

  private handleCourseChange(event: CourseChangeEvent): void {
    const slug = this.currentSlug;
    if (!slug || !isPlatformBrowser(this.platformId)) return;

    const currentId = this.lastCourse?.id;
    const matchesId = !!currentId && !!event.courseId && event.courseId === currentId;
    const matchesSlug = event.course?.slug === slug;
    if (!matchesId && !matchesSlug) return;

    this.refreshRequests$.next();
  }

  ngOnDestroy(): void {
    this.scrollObserver?.disconnect();
    this.scrollObserver = null;
    if (isPlatformBrowser(this.platformId)) {
      this.clearBodyClasses();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showRegistrationModal) {
      this.closeRegistration();
    }
  }

  get enrollmentReceiptUrl(): string {
    const title = this.vm?.title ?? 'el curso';
    return buildWhatsAppUrl(
      this.whatsappNumber,
      `Hola, quiero enviar el comprobante de pre-inscripción para "${title}".`,
    );
  }

  /* ------------------------------------------------------------------------
     Carga y armado del ViewModel
     ------------------------------------------------------------------------ */

  private resetView(): void {
    this.loadRequestId++;
    this.loading = true;
    this.error = null;
    this.vm = null;
    this.lastCourse = null;
    this.lastModules = [];
    this.lastContentsByModule = {};
    this.reviews = getInitialCourseReviews();
    this.isAuthor = false;
    this.showRegistrationModal = false;
    this.showStickyCta = false;
    this.registrationSuccess = false;
    this.registrationError = null;
    this.registrationForm = { full_name: '', email: '', phone: '' };

    this.detachScrollObservers();
    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.remove('cd-offer-in-view', 'cd-sticky-visible', 'cd-modal-open');
    }
  }

  private async loadCourseBySlug(
    slug: string,
    requestId: number,
    releaseTask: (() => void) | null,
  ): Promise<void> {
    try {
      const response = await firstValueFrom(this.coursesService.getCourseBySlug(slug));
      if (this.currentSlug !== slug || this.loadRequestId !== requestId) return;
      await this.handleCourseResponse(response, slug, requestId);
    } catch (error) {
      if (this.currentSlug === slug && this.loadRequestId === requestId) {
        this.logger.error(`Unexpected error loading course ${slug}`, error);
        this.error = 'Error al cargar el curso.';
        this.loading = false;
        this.cd.detectChanges();
      }
    } finally {
      releaseTask?.();
    }
  }

  /**
   * Refresca el detalle sin desmontar la vista: si falla un request transitorio
   * se conserva el contenido ya publicado en pantalla.
   */
  private async refreshCourse(): Promise<void> {
    const slug = this.currentSlug;
    if (!slug) return;
    const requestId = ++this.loadRequestId;

    try {
      const response = await firstValueFrom(this.coursesService.getCourseBySlug(slug));
      if (this.currentSlug !== slug || this.loadRequestId !== requestId) return;

      if (response.error) {
        this.logger.warn(`Transient error refreshing course ${slug}; keeping current view`, response.error);
        if (!this.lastCourse) {
          this.error = 'Error al cargar el curso.';
          this.loading = false;
          this.cd.detectChanges();
        }
        return;
      }

      if (!response.data) {
        this.lastCourse = null;
        this.vm = null;
        this.error = 'Curso no encontrado';
        this.loading = false;
        this.cd.detectChanges();
        return;
      }

      await this.loadCourseData(response.data, { preserveView: !!this.lastCourse, requestId, slug });
    } catch (error) {
      if (this.currentSlug !== slug || this.loadRequestId !== requestId) return;
      this.logger.warn(`Transient error refreshing course ${slug}; keeping current view`, error);
      if (!this.lastCourse) {
        this.error = 'Error al cargar el curso.';
        this.loading = false;
        this.cd.detectChanges();
      }
    }
  }

  private async handleCourseResponse(
    response: { data: Course | null; error: unknown },
    slug: string,
    requestId: number,
  ): Promise<void> {
    try {
      if (this.currentSlug !== slug || this.loadRequestId !== requestId) return;
      if (response.error || !response.data) {
        this.error = 'Curso no encontrado';
        this.loading = false;
        this.cd.detectChanges();
        return;
      }
      await this.loadCourseData(response.data, { requestId, slug });
    } catch (error) {
      if (this.currentSlug !== slug || this.loadRequestId !== requestId) return;
      this.logger.error('Error loading course detail', error);
      this.error = 'Error al cargar el curso.';
      this.loading = false;
      this.cd.detectChanges();
    }
  }

  private async loadCourseData(
    course: Course,
    options: { preserveView?: boolean; slug: string; requestId: number },
  ): Promise<void> {
    const preserveView = options.preserveView === true;
    const { slug, requestId } = options;
    const isCurrentRequest = () => this.currentSlug === slug && this.loadRequestId === requestId;

    if (!isCurrentRequest()) return;

    const previousCourse = this.lastCourse;
    const sameCourse = previousCourse?.id === course.id;
    const previousModules = sameCourse ? this.lastModules : [];
    const previousContents = sameCourse ? this.lastContentsByModule : {};
    let modules: CourseModule[] = previousModules;
    let contentsByModule: Record<string, CourseModuleContent[]> = { ...previousContents };

    try {
      const modulesResponse = await firstValueFrom(
        this.coursesService.getModulesByCourseId(course.id),
      );
      if (!isCurrentRequest()) return;

      if (modulesResponse.error) {
        this.logger.warn(
          `Could not load modules for course ${course.id}; keeping previous data`,
          modulesResponse.error,
        );
      } else {
        modules = modulesResponse.data ?? [];
        const nextContents: Record<string, CourseModuleContent[]> = {};
        const entries = await Promise.all(
          modules.map(async (module) => {
            try {
              const contentsResponse = await firstValueFrom(
                this.coursesService.getModuleContents(module.id),
              );
              if (!isCurrentRequest()) {
                return [module.id, previousContents[module.id] ?? []] as const;
              }
              if (contentsResponse.error) {
                this.logger.warn(
                  `Could not load contents for module ${module.id}; keeping previous data`,
                  contentsResponse.error,
                );
                return [module.id, previousContents[module.id] ?? []] as const;
              }
              return [module.id, contentsResponse.data ?? []] as const;
            } catch (contentError) {
              if (isCurrentRequest()) {
                this.logger.warn(
                  `Could not load contents for module ${module.id}; keeping previous data`,
                  contentError,
                );
              }
              return [module.id, previousContents[module.id] ?? []] as const;
            }
          }),
        );
        if (!isCurrentRequest()) return;
        for (const [moduleId, contents] of entries) {
          nextContents[moduleId] = contents;
        }
        contentsByModule = nextContents;
      }
    } catch (error) {
      if (!isCurrentRequest()) return;
      this.logger.warn(
        `Could not load modules for course ${course.id}; keeping previous data`,
        error,
      );
    }

    if (!isCurrentRequest()) return;

    const profile = this.authService.getCurrentProfile();
    this.isAuthor = !!profile && profile.id === course.author_id;
    this.lastCourse = course;
    if (!preserveView) {
      this.reviews = getInitialCourseReviews();
    }
    this.lastModules = modules;
    this.lastContentsByModule = contentsByModule;
    this.rebuildViewModel();
    if (this.vm) this.setSEO(course, this.vm);

    this.loading = false;
    if (!preserveView) {
      this.offerInView = true;
      this.offerPassed = false;
      this.closingVisible = false;
      this.applyFloatingState();
    }
    this.cd.detectChanges();
  }

  private rebuildViewModel(): void {
    if (!this.lastCourse) return;
    this.vm = buildCourseDetailViewModel({
      course: this.lastCourse,
      modules: this.lastModules,
      contentsByModule: this.lastContentsByModule,
      reviews: this.reviews,
      whatsappNumber: this.whatsappNumber,
    });
  }

  private setSEO(course: Course, vm: CourseDetailViewModel): void {
    this.seoService.setPageData({
      title: `${vm.title} | Arecofix Academy`,
      description: vm.hero.promise,
      imageUrl: course.image_url || 'assets/img/branding/og-academy.jpg',
      type: 'article',
    });
  }

  /* ------------------------------------------------------------------------
     Reseñas: el listado es la única fuente del contador y del promedio
     ------------------------------------------------------------------------ */

  onReviewSubmitted(submission: ReviewSubmission): void {
    if (!this.lastCourse || !submission.text.trim()) return;

    const name = this.resolveReviewerName();
    const rating = Math.min(5, Math.max(1, Math.round(Number(submission.rating) || 5)));
    const review: CourseReview = {
      id: `local-${Date.now()}`,
      name,
      initials: getInitials(name),
      rating,
      date: 'Hace un momento',
      comment: submission.text.trim(),
    };

    this.reviews = [review, ...this.reviews];
    this.rebuildViewModel();
    this.cd.markForCheck();
  }

  private resolveReviewerName(): string {
    const profile = this.authService.getCurrentProfile();
    const fullName = profile?.full_name?.trim();
    if (fullName) return fullName;
    const displayName = profile?.display_name?.trim();
    if (displayName) return displayName;
    const composed = [profile?.first_name, profile?.last_name]
      .map((part) => part?.trim())
      .filter((part): part is string => !!part);
    if (composed.length > 0) return composed.join(' ');
    return 'Estudiante';
  }

  /* ------------------------------------------------------------------------
     Observers: oferta principal fuera del viewport + cierre aún no visible
     ------------------------------------------------------------------------ */

  private setupScrollObservers(): void {
    if (
      !isPlatformBrowser(this.platformId) ||
      typeof IntersectionObserver === 'undefined' ||
      !this.heroOfferRef ||
      !this.closingCtaRef
    ) {
      return;
    }

    this.scrollObserver?.disconnect();
    this.scrollObserver = new IntersectionObserver(
      (entries) => this.handleIntersections(entries),
      { threshold: 0 },
    );
    this.scrollObserver.observe(this.heroOfferRef.nativeElement);
    this.scrollObserver.observe(this.closingCtaRef.nativeElement);
  }

  private handleIntersections(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      const target = this.resolveObserverTarget(entry.target);
      if (target === 'hero') {
        this.offerInView = entry.isIntersecting;
        this.offerPassed = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
      } else if (target === 'closing') {
        this.closingVisible = entry.isIntersecting;
      }
    }
    this.applyFloatingState();
  }

  private resolveObserverTarget(target: Element): ObserverTarget | null {
    if (target === this.heroOfferRef?.nativeElement) return 'hero';
    if (target === this.closingCtaRef?.nativeElement) return 'closing';
    return null;
  }

  private detachScrollObservers(): void {
    this.scrollObserver?.disconnect();
    this.scrollObserver = null;
    this.offerInView = false;
    this.offerPassed = false;
    this.closingVisible = false;
    this.showStickyCta = false;
    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.remove('cd-offer-in-view', 'cd-sticky-visible');
    }
  }

  private applyFloatingState(): void {
    const offerIsInView = this.offerInView;
    const shouldShowSticky =
      this.offerPassed && !this.closingVisible && !this.showRegistrationModal;

    this.showStickyCta = shouldShowSticky;

    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.toggle('cd-offer-in-view', offerIsInView);
      document.body.classList.toggle('cd-sticky-visible', shouldShowSticky);
    }
    this.cd.markForCheck();
  }

  /* ------------------------------------------------------------------------
     Modal de pre-inscripción
     ------------------------------------------------------------------------ */

  openRegistration(): void {
    if (!this.vm) return;
    this.showRegistrationModal = true;
    this.registrationSuccess = false;
    this.registrationError = null;
    this.registrationForm = { full_name: '', email: '', phone: '' };
    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.add('cd-modal-open');
    }
    this.applyFloatingState();
    this.cd.markForCheck();
  }

  closeRegistration(): void {
    this.showRegistrationModal = false;
    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.remove('cd-modal-open');
    }
    this.applyFloatingState();
    this.cd.markForCheck();
  }

  async submitRegistration(): Promise<void> {
    const course = this.lastCourse;
    if (
      !course ||
      !this.registrationForm.full_name.trim() ||
      !this.registrationForm.email.trim() ||
      !this.registrationForm.phone.trim()
    ) {
      this.registrationError = 'Completá todos los campos para continuar.';
      return;
    }

    this.registering = true;
    this.registrationError = null;
    this.cd.markForCheck();

    try {
      const response = await this.coursesService.registerStudent({
        course_id: course.id,
        course_title: course.title,
        ...this.registrationForm,
      });
      if (response.error) {
        this.registrationError =
          'No pudimos completar la pre-inscripción. Intentá nuevamente.';
      } else {
        this.registrationSuccess = true;
        this.analytics.capture('generate_lead', {
          form_name: 'course_preinscription',
          method: 'form',
          course_slug: this.currentSlug || '',
          course_id: course.id,
        });
      }
    } catch {
      this.registrationError = 'Hubo un error de conexión. Intentá nuevamente.';
    } finally {
      this.registering = false;
      this.cd.markForCheck();
    }
  }

  private clearBodyClasses(): void {
    for (const className of this.bodyClasses) {
      document.body.classList.remove(className);
    }
  }
}
