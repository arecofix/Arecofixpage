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
import { firstValueFrom, switchMap } from 'rxjs';
import { CoursesService } from '@app/core/services/courses.service';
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

    let releaseTask: (() => void) | null = null;
    if (this.pendingTasks) releaseTask = this.pendingTasks.add();

    this.route.paramMap
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        switchMap((params) => {
          const slug = params.get('slug');
          if (!slug) throw new Error('Curso no encontrado');
          this.resetView();
          return this.coursesService.getCourseBySlug(slug);
        }),
      )
      .subscribe({
        next: (response: { data: Course | null; error: unknown }) => {
          void this.handleCourseResponse(response, releaseTask);
          releaseTask = null;
        },
        error: () => {
          this.error = 'Error al cargar el curso.';
          this.loading = false;
          this.cd.detectChanges();
          releaseTask?.();
          releaseTask = null;
        },
      });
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

  private async handleCourseResponse(
    response: { data: Course | null; error: unknown },
    releaseTask: (() => void) | null,
  ): Promise<void> {
    try {
      if (response.error || !response.data) {
        this.error = 'Curso no encontrado';
        this.loading = false;
        this.cd.detectChanges();
        return;
      }
      await this.loadCourseData(response.data);
    } catch {
      this.error = 'Error al cargar el curso.';
      this.loading = false;
      this.cd.detectChanges();
    } finally {
      releaseTask?.();
    }
  }

  private async loadCourseData(course: Course): Promise<void> {
    this.lastCourse = course;
    this.reviews = getInitialCourseReviews();

    const profile = this.authService.getCurrentProfile();
    this.isAuthor = !!profile && profile.id === course.author_id;

    let modules: CourseModule[] = [];
    const contentsByModule: Record<string, CourseModuleContent[]> = {};

    try {
      const modulesResponse = await firstValueFrom(
        this.coursesService.getModulesByCourseId(course.id),
      );
      modules = modulesResponse.data ?? [];

      const entries = await Promise.all(
        modules.map(async (module) => {
          const contentsResponse = await firstValueFrom(
            this.coursesService.getModuleContents(module.id),
          );
          return [module.id, contentsResponse.data ?? []] as const;
        }),
      );
      for (const [moduleId, contents] of entries) {
        contentsByModule[moduleId] = contents;
      }
    } catch {
      modules = [];
    }

    this.lastModules = modules;
    this.lastContentsByModule = contentsByModule;
    this.rebuildViewModel();
    if (this.vm) this.setSEO(course, this.vm);

    this.loading = false;
    this.offerInView = true;
    this.offerPassed = false;
    this.closingVisible = false;
    this.applyFloatingState();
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
