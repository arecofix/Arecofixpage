import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { firstValueFrom } from 'rxjs';

import {
  Course,
  CourseExamQuestion,
  CoursesService,
  Module,
} from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { buildPostgrestOr } from '@app/core/utils/postgrest-filter.util';
import { ToastService } from '@app/shared/services/toast.service';
import { ModuleContent } from '@app/admin/courses/materials/admin-course-materials-page';
import { EnrollmentStatusCalculator } from '@app/features/courses/domain/services/enrollment-status.calculator';
import {
  EffectiveEnrollmentStatus,
  EnrollmentStatus,
  PaymentPlanStatus,
} from '@app/features/courses/domain/entities/course.entity';

type CampusState = 'loading' | 'ready' | 'no-access' | 'not-found' | 'error';

/** Roles con acceso de staff al aula (pueden ver borradores y módulos aún bloqueados). */
const STAFF_ROLES = new Set<string>(['admin', 'staff', 'super_admin', 'tenant_owner']);
/** Roles a los que se les ofrece el acceso directo al editor del curso. */
const EDITOR_ROLES = new Set<string>(['admin', 'super_admin', 'instructor']);

const DEFAULT_COURSE_IMAGE = '/assets/img/cursos/1.jpg';
const MAX_DESCRIPTION_BLOCKS = 6;
const MAX_BLOCK_LENGTH = 320;

interface EnrollmentRow {
  id: string;
  status: EnrollmentStatus | string;
  payment_plan_status?: PaymentPlanStatus | string | null;
  next_due_date?: string | null;
}

export interface CampusModuleView {
  id: string;
  order: number;
  title: string;
  description: string | null;
  contents: ModuleContent[];
  /** Bloqueo real (fecha programada o secuencia pendiente), independiente de los permisos del visitante. */
  locked: boolean;
  unlockNote: string | null;
  completed: number;
  total: number;
  percent: number;
  expanded: boolean;
  hasExam: boolean;
}

export interface ExamResultView {
  score: number;
  passed: boolean;
  correct_answers: number;
  total_questions: number;
  progress?: unknown;
}

interface ExamProgressPayload {
  progress?: number;
  certificate_id?: string;
}

@Component({
  selector: 'app-student-campus-page',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, A11yModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './student-campus-page.html',
})
export class StudentCampusPage implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly coursesService = inject(CoursesService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly supabase = inject(SUPABASE_CLIENT);

  /** Estado de la vista completa (evita combinar varios booleanos sueltos). */
  readonly state = signal<CampusState>('loading');
  readonly loadError = signal<string | null>(null);

  readonly course = signal<Course | null>(null);
  readonly modules = signal<Module[]>([]);
  private readonly contentsMap = signal<Record<string, ModuleContent[]>>({});
  private readonly expandedModuleId = signal<string | null>(null);
  readonly contentsError = signal(false);

  readonly hasAccess = signal(false);
  readonly isGracePeriod = signal(false);
  readonly isBlocked = signal(false);
  readonly enrollmentEffectiveStatus = signal<EffectiveEnrollmentStatus | null>(null);

  readonly isAuthor = signal(false);
  readonly isStaff = signal(false);
  readonly role = signal<string | null>(null);

  readonly completedContents = signal<ReadonlySet<string>>(new Set<string>());
  readonly certificateId = signal<string | null>(null);
  readonly serverProgress = signal<number | null>(null);
  readonly markingCompleted = signal<Record<string, boolean>>({});
  readonly avatarFailed = signal(false);

  // --- Examen ---
  readonly activeExam = signal<ModuleContent | null>(null);
  readonly activeExamQuestions = signal<CourseExamQuestion[]>([]);
  activeExamAnswers: Record<string, number> = {};
  readonly examLoading = signal(false);
  readonly submittingExam = signal(false);
  readonly examResult = signal<ExamResultView | null>(null);
  readonly examTimeRemaining = signal<number | null>(null);
  private timerInterval: ReturnType<typeof setInterval> | null = null;

  // --- Derivados ---
  readonly courseId = computed(() => this.course()?.id ?? '');
  readonly courseSlug = computed(() => this.course()?.slug ?? '');

  readonly canEditCourse = computed(() => {
    if (this.isAuthor()) return true;
    const currentRole = this.role();
    return !!currentRole && EDITOR_ROLES.has(currentRole);
  });

  /** Autor o staff pueden previsualizar módulos todavía bloqueados. */
  readonly canPreviewLocked = computed(() => this.isAuthor() || this.isStaff());

  readonly heroImage = computed(() => this.resolveAssetUrl(this.course()?.image_url) ?? DEFAULT_COURSE_IMAGE);
  readonly heroSummary = computed(() => this.course()?.short_description?.trim() || null);

  readonly courseLevelLabel = computed(() => {
    switch (this.course()?.level) {
      case 'basic':
        return 'Nivel básico';
      case 'intermediate':
        return 'Nivel intermedio';
      case 'advanced':
        return 'Nivel avanzado';
      case 'all':
        return 'Todos los niveles';
      default:
        return null;
    }
  });

  readonly instructorName = computed(() => this.course()?.instructor_name?.trim() || null);
  readonly instructorRole = computed(() => this.course()?.instructor_role?.trim() || 'Docente');
  readonly instructorBio = computed(() => this.course()?.instructor_bio?.trim() || null);
  readonly instructorInitials = computed(() => {
    const name = this.instructorName();
    if (!name) return '';
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  });
  readonly instructorAvatar = computed(() => {
    if (this.avatarFailed()) return null;
    return this.resolveAssetUrl(this.course()?.instructor_avatar);
  });

  readonly totalModules = computed(() => this.modules().length);

  private readonly allContents = computed<ModuleContent[]>(() =>
    Object.values(this.contentsMap()).flat()
  );

  readonly totalLessons = computed(() => this.allContents().length);

  readonly completedLessons = computed(() => {
    const completed = this.completedContents();
    return this.allContents().filter((content) => !!content.id && completed.has(content.id)).length;
  });

  private readonly examCount = computed(
    () => this.allContents().filter((content) => content.type === 'exam').length
  );

  readonly courseDescriptionBlocks = computed(() =>
    this.buildDescriptionBlocks(this.course()?.description)
  );

  readonly audienceItems = computed(() =>
    (this.course()?.audience_list ?? [])
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter((item) => item.length > 0)
  );

  readonly courseIncludes = computed<string[]>(() => {
    const items: string[] = [];
    const modules = this.totalModules();
    const lessons = this.totalLessons();

    if (modules > 0) {
      items.push(modules === 1 ? '1 módulo de contenido' : `${modules} módulos de contenido`);
    }
    if (lessons > 0) {
      items.push(
        lessons === 1 ? '1 clase y material de estudio' : `${lessons} clases y materiales de estudio`
      );
    }
    const exams = this.examCount();
    if (exams > 0) {
      items.push(exams === 1 ? '1 examen de autoevaluación' : `${exams} exámenes de autoevaluación`);
    }
    const contentHours = this.course()?.hours_content ?? 0;
    if (contentHours > 0) {
      items.push(`${contentHours} horas de contenido`);
    }
    const duration = this.course()?.duration?.trim();
    if (duration) {
      items.push(`Duración: ${duration}`);
    }
    items.push('Certificado digital con validación QR');
    return items;
  });

  /** Métrica honesta: si hay módulos bloqueados no conocemos el total de clases del curso. */
  readonly hasLockedModules = computed(() => this.modules().some((module) => this.isDateLocked(module)));
  readonly lessonsMetricLabel = computed(() => {
    const total = this.totalLessons();
    if (total === 0) return null;
    if (this.hasLockedModules()) {
      return total === 1 ? '1 clase disponible' : `${total} clases disponibles`;
    }
    return total === 1 ? '1 clase' : `${total} clases`;
  });

  readonly progressPercent = computed(() => {
    if (this.certificateId()) return 100;

    const reported = this.serverProgress();
    if (reported !== null && Number.isFinite(reported)) {
      return this.clampPercent(reported);
    }

    const total = this.totalLessons();
    if (total === 0) return 0;

    const ratio = Math.round((this.completedLessons() / total) * 100);
    // Si hay contenido bloqueado, el 100% local no equivale a curso finalizado.
    return this.hasLockedModules() ? Math.min(ratio, 99) : this.clampPercent(ratio);
  });

  readonly moduleViews = computed<CampusModuleView[]>(() => {
    const modules = this.modules();
    const contentsMap = this.contentsMap();
    const completed = this.completedContents();
    const expandedId = this.expandedModuleId();
    const blocked = this.isBlocked();
    const sequential = this.course()?.unlock_strategy === 'SEQUENTIAL';

    return modules.map((module, index) => {
      const id = module.id ?? `module-${index}`;
      const contents = contentsMap[id] ?? [];
      const dateLocked = this.isDateLocked(module);

      let sequenceLocked = false;
      if (!dateLocked && sequential && index > 0) {
        const previousId = modules[index - 1]?.id;
        const previousContents = previousId ? contentsMap[previousId] ?? [] : [];
        if (previousContents.length > 0) {
          sequenceLocked = !previousContents.every(
            (content) => !!content.id && completed.has(content.id)
          );
        }
      }

      const locked = blocked || dateLocked || sequenceLocked;
      const done = contents.filter((content) => !!content.id && completed.has(content.id)).length;
      const total = contents.length;

      return {
        id,
        order: index + 1,
        title: module.title,
        description: module.description?.trim() ? module.description : null,
        contents,
        locked,
        unlockNote: locked ? this.buildUnlockNote(module, dateLocked, sequenceLocked, blocked) : null,
        completed: done,
        total,
        percent: total > 0 ? Math.round((done / total) * 100) : 0,
        expanded: expandedId === id,
        hasExam: contents.some((content) => content.type === 'exam'),
      };
    });
  });

  readonly certificatePdfUrl = computed(() => {
    const id = this.certificateId();
    return id ? `/api/academy/certificates/${id}/pdf` : null;
  });

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.state.set('not-found');
      return;
    }
    void this.loadCourseData(slug);
  }

  ngOnDestroy(): void {
    this.clearExamTimer();
  }

  retry(): void {
    const slug = this.route.snapshot.paramMap.get('slug');
    if (slug) {
      void this.loadCourseData(slug);
    }
  }

  // --- Carga ---

  async loadCourseData(slug: string): Promise<void> {
    this.state.set('loading');
    this.loadError.set(null);
    this.contentsError.set(false);
    this.avatarFailed.set(false);

    try {
      const authState = await this.authService.waitForAuth();
      const profile = authState.profile ?? this.authService.getCurrentProfile();
      const currentRole = profile?.role ?? null;
      this.role.set(currentRole);
      this.isStaff.set(!!currentRole && STAFF_ROLES.has(currentRole));

      const courseResult = await firstValueFrom(this.coursesService.getCourseBySlug(slug));
      if (courseResult.error) {
        throw courseResult.error;
      }
      const course = courseResult.data;
      if (!course) {
        this.course.set(null);
        this.state.set('not-found');
        return;
      }
      this.course.set(course);

      const isAuthor = !!profile?.id && course.author_id === profile.id;
      this.isAuthor.set(isAuthor);

      const email = (authState.user?.email ?? profile?.email ?? '').trim().toLowerCase();
      const userId = authState.user?.id ?? profile?.id ?? null;

      let access = isAuthor || this.isStaff();
      if (!access) {
        const enrollment = await this.findEnrollment(course.id, email, userId);
        if (enrollment) {
          access = true;
          this.applyEnrollmentStatus(enrollment);
        }
      }
      this.hasAccess.set(access);

      const modulesResult = await firstValueFrom(
        this.coursesService.getModulesByCourseId(course.id)
      );
      const modules = modulesResult.data ?? [];
      this.modules.set(modules);
      this.expandedModuleId.set(this.firstOpenModuleId(modules));

      if (access && !this.isBlocked()) {
        await this.loadContents(modules);
      }
      if (access) {
        await this.loadProgress(course.id, email);
      }

      this.state.set(access ? 'ready' : 'no-access');
    } catch (error) {
      this.loadError.set(this.describeError(error));
      this.state.set('error');
    }
  }

  private async findEnrollment(
    courseId: string,
    email: string,
    userId: string | null
  ): Promise<EnrollmentRow | null> {
    if (!email && !userId) return null;

    let query = this.supabase
      .from('course_enrollments')
      .select('id, status, payment_plan_status, next_due_date')
      .eq('course_id', courseId)
      .in('status', ['confirmed', 'in_progress', 'completed']);

    if (email && userId) {
      query = query.or(buildPostgrestOr([
        { column: 'email', operator: 'ilike', value: email },
        { column: 'user_id', operator: 'eq', value: userId },
      ]));
    } else if (userId) {
      query = query.eq('user_id', userId);
    } else {
      query = query.ilike('email', email);
    }

    const { data, error } = await query.limit(1).maybeSingle();
    if (error) return null;
    return (data ?? null) as EnrollmentRow | null;
  }

  private applyEnrollmentStatus(enrollment: EnrollmentRow): void {
    if (this.isAuthor() || this.isStaff()) return;

    const effective = EnrollmentStatusCalculator.calculate(
      enrollment.payment_plan_status || enrollment.status,
      enrollment.next_due_date
    );
    this.enrollmentEffectiveStatus.set(effective);
    this.isGracePeriod.set(effective === 'grace_period');
    this.isBlocked.set(effective === 'suspended' || effective === 'pending_payment');
  }

  private async loadContents(modules: Module[]): Promise<void> {
    const canPreview = this.canPreviewLocked();
    const loadable = modules.filter(
      (module): module is Module & { id: string } =>
        !!module.id && (canPreview || !this.isDateLocked(module))
    );

    const results = await Promise.allSettled(
      loadable.map(async (module) => {
        const result = await firstValueFrom(this.coursesService.getModuleContents(module.id));
        if (result.error) {
          throw result.error;
        }
        return [module.id, result.data ?? []] as const;
      })
    );

    const nextMap: Record<string, ModuleContent[]> = {};
    let failed = false;
    for (const result of results) {
      if (result.status === 'fulfilled') {
        nextMap[result.value[0]] = result.value[1];
      } else {
        failed = true;
      }
    }

    this.contentsMap.set(nextMap);
    this.contentsError.set(failed);
  }

  private async loadProgress(courseId: string, email: string): Promise<void> {
    try {
      const result = await firstValueFrom(
        this.coursesService.getCourseProgress(courseId, email || undefined)
      );
      if (result.data) {
        this.completedContents.set(new Set(result.data.completed_contents));
        this.certificateId.set(result.data.certificate_id ?? null);
      }
    } catch {
      // El progreso local (contenidos ya cargados) sigue siendo utilizable.
    }
  }

  // --- Módulos ---

  /** Compatibilidad con la lógica previa: indica si el módulo está habilitado. */
  isModuleUnlocked(module: Module | null | undefined): boolean {
    if (!module) return false;
    const view = this.moduleViews().find((item) => item.id === module.id);
    return view ? !view.locked : false;
  }

  isDateLocked(module: Module | null | undefined): boolean {
    if (!module?.unlock_date) return false;
    const unlockTime = new Date(module.unlock_date).getTime();
    return Number.isFinite(unlockTime) && unlockTime > Date.now();
  }

  onModuleSelected(moduleId: string): void {
    this.expandedModuleId.set(moduleId);
  }

  toggleModule(moduleId: string): void {
    this.expandedModuleId.set(this.expandedModuleId() === moduleId ? null : moduleId);
  }

  scrollToModule(moduleId: string, event?: Event): void {
    event?.preventDefault();
    this.expandedModuleId.set(moduleId);

    if (typeof document === 'undefined') return;
    const target = document.getElementById(`module-${moduleId}`);
    // jsdom (tests) no implementa scrollIntoView: se ignora sin romper.
    if (typeof target?.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private firstOpenModuleId(modules: Module[]): string | null {
    const open = modules.find((module) => !!module.id && !this.isDateLocked(module));
    return open?.id ?? modules[0]?.id ?? null;
  }

  private buildUnlockNote(
    module: Module,
    dateLocked: boolean,
    sequenceLocked: boolean,
    blocked: boolean
  ): string {
    if (dateLocked) {
      const date = this.formatUnlockDate(module.unlock_date);
      return date ? `Disponible el ${date}` : 'Disponible próximamente';
    }
    if (sequenceLocked) {
      return 'Se habilita al completar el módulo anterior';
    }
    if (blocked) {
      return 'Acceso suspendido hasta regularizar tu cuota';
    }
    return 'Disponible próximamente';
  }

  formatUnlockDate(iso: string | null | undefined): string {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  moduleStatusLabel(view: CampusModuleView): string {
    if (view.locked) return 'Bloqueado';
    if (view.total === 0) return 'Sin materiales';
    if (view.completed === view.total) return 'Completado';
    if (view.completed > 0) return 'En curso';
    return 'Sin comenzar';
  }

  // --- Recursos ---

  resourceHref(resource: ModuleContent): string | null {
    if (resource.type === 'text') return null;
    const url = (resource.url ?? '').trim();
    if (!url || url === '#') return null;
    return url;
  }

  resourceTitle(resource: ModuleContent): string {
    return resource.title?.trim() || this.getTypeLabel(resource.type);
  }

  isCompleted(contentId: string | undefined): boolean {
    return !!contentId && this.completedContents().has(contentId);
  }

  isMarking(contentId: string | undefined): boolean {
    return !!contentId && !!this.markingCompleted()[contentId];
  }

  getTypeLabel(type: string): string {
    switch (type) {
      case 'video':
        return 'Video clase';
      case 'document':
        return 'Material de estudio';
      case 'link':
        return 'Enlace externo';
      case 'text':
        return 'Lectura';
      case 'exam':
        return 'Examen';
      case 'image':
        return 'Imagen';
      default:
        return 'Recurso';
    }
  }

  getTypeIcon(type: string): string {
    switch (type) {
      case 'video':
        return 'fas fa-play';
      case 'document':
        return 'fas fa-file-pdf';
      case 'link':
        return 'fas fa-link';
      case 'text':
        return 'fas fa-align-left';
      case 'exam':
        return 'fas fa-clipboard-list';
      case 'image':
        return 'fas fa-image';
      default:
        return 'fas fa-paperclip';
    }
  }

  getTypeTone(type: string): string {
    switch (type) {
      case 'video':
        return 'bg-[#AB4948]/10 text-[#AB4948] dark:bg-[#AB4948]/20 dark:text-[#F0A79D]';
      case 'document':
        return 'bg-[#486EAB]/10 text-[#2F4C78] dark:bg-[#486EAB]/20 dark:text-[#9DBEEF]';
      case 'link':
        return 'bg-[#4CAA47]/12 text-[#2E6E2B] dark:bg-[#4CAA47]/20 dark:text-[#BBECB8]';
      case 'exam':
        return 'bg-[#6C5AA8]/12 text-[#4B3D7A] dark:bg-[#6C5AA8]/25 dark:text-[#C9BCF0]';
      case 'text':
        return 'bg-[#C07C2B]/12 text-[#8A5A16] dark:bg-[#C07C2B]/20 dark:text-[#F0C48C]';
      default:
        return 'bg-[#5B6B57]/10 text-[#5B6B57] dark:bg-white/10 dark:text-[#BDC0C1]';
    }
  }

  markContentAsCompleted(contentId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    if (this.isBlocked()) {
      this.toastService.show(
        'Tu membresía está vencida o suspendida. Renueva tu membresía para continuar.',
        'error'
      );
      return;
    }
    if (this.completedContents().has(contentId)) return;

    this.markingCompleted.update((state) => ({ ...state, [contentId]: true }));
    this.coursesService.markContentCompleted(contentId).subscribe({
      next: (res) => {
        this.markingCompleted.update((state) => ({ ...state, [contentId]: false }));
        if (res.error || !res.data) {
          this.toastService.show('No pudimos guardar tu progreso. Intentá nuevamente.', 'error');
          return;
        }
        if (typeof res.data.progress === 'number') {
          this.serverProgress.set(res.data.progress);
        }
        const updated = new Set(this.completedContents());
        updated.add(contentId);
        this.completedContents.set(updated);
        if (res.data.certificate_id) {
          this.certificateId.set(res.data.certificate_id);
        }
      },
      error: () => {
        this.markingCompleted.update((state) => ({ ...state, [contentId]: false }));
        this.toastService.show('No pudimos guardar tu progreso. Intentá nuevamente.', 'error');
      },
    });
  }

  onAvatarError(): void {
    this.avatarFailed.set(true);
  }

  // --- Examen ---

  openExam(resource: ModuleContent): void {
    if (this.isBlocked()) {
      this.toastService.show(
        'Tu membresía está vencida o suspendida. Renueva tu membresía para continuar.',
        'error'
      );
      return;
    }

    this.activeExam.set(resource);
    this.examResult.set(null);
    this.activeExamAnswers = {};
    this.examLoading.set(true);

    const storage = this.storage;
    if (storage && resource.id) {
      try {
        const saved = storage.getItem(`exam_answers_${resource.id}`);
        if (saved) {
          this.activeExamAnswers = JSON.parse(saved) as Record<string, number>;
        }
      } catch {
        // Respuestas previas corruptas: se empieza de cero.
      }
    }

    const metadata = resource.metadata as { time_limit_minutes?: number } | undefined;
    const timeLimitMinutes = metadata?.time_limit_minutes || 15;
    const totalSeconds = timeLimitMinutes * 60;
    const storageKey = `exam_start_${resource.id}`;
    let startTime = 0;

    if (storage) {
      const stored = Number(storage.getItem(storageKey));
      if (Number.isFinite(stored) && stored > 0) {
        startTime = stored;
      } else {
        startTime = Date.now();
        storage.setItem(storageKey, String(startTime));
      }
    } else {
      startTime = Date.now();
    }

    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const remaining = Math.max(0, totalSeconds - elapsed);
    this.examTimeRemaining.set(remaining);

    this.clearExamTimer();

    if (remaining <= 0) {
      this.toastService.show('El tiempo para este examen ha expirado.', 'info');
    } else {
      this.timerInterval = setInterval(() => {
        const current = this.examTimeRemaining();
        if (current === null || current <= 1) {
          this.clearExamTimer();
          this.examTimeRemaining.set(0);
          this.toastService.show('¡Tiempo agotado! Enviando examen automáticamente...', 'info');
          this.submitExam();
        } else {
          this.examTimeRemaining.set(current - 1);
        }
      }, 1000);
    }

    const contentId = resource.id;
    if (!contentId) {
      this.examLoading.set(false);
      this.activeExamQuestions.set([]);
      return;
    }

    this.coursesService.getExamQuestions(contentId).subscribe((res) => {
      this.examLoading.set(false);
      this.activeExamQuestions.set(res.data ?? []);
    });
  }

  onAnswerChange(questionId: string, optionIndex: number): void {
    this.activeExamAnswers[questionId] = optionIndex;
    const storage = this.storage;
    const examId = this.activeExam()?.id;
    if (!storage || !examId) return;
    try {
      storage.setItem(`exam_answers_${examId}`, JSON.stringify(this.activeExamAnswers));
    } catch {
      // Sin persistencia local: el examen sigue funcionando en memoria.
    }
  }

  closeExam(): void {
    if (this.submittingExam()) return;
    this.clearExamTimer();
    this.activeExam.set(null);
    this.examResult.set(null);
    this.examTimeRemaining.set(null);
  }

  submitExam(): void {
    const exam = this.activeExam();
    if (!exam?.id) return;

    this.clearExamTimer();

    const questions = this.activeExamQuestions();
    const timeRemaining = this.examTimeRemaining();
    if (timeRemaining !== 0) {
      const unanswered = questions.some(
        (question) => this.activeExamAnswers[question.id] === undefined
      );
      if (unanswered) {
        this.toastService.show(
          'Por favor, responde a todas las preguntas antes de entregar el examen.',
          'info'
        );
        return;
      }
    }

    this.submittingExam.set(true);
    const examId = exam.id;
    const payload = Object.keys(this.activeExamAnswers).map((questionId) => ({
      question_id: questionId,
      selected_index: this.activeExamAnswers[questionId],
    }));

    this.coursesService.submitExam(examId, payload).subscribe({
      next: (res) => {
        this.submittingExam.set(false);
        const storage = this.storage;
        if (storage) {
          storage.removeItem(`exam_start_${examId}`);
          storage.removeItem(`exam_answers_${examId}`);
        }

        if (res.error) {
          this.toastService.show('Error al enviar el examen: ' + this.describeError(res.error), 'error');
          return;
        }

        this.examResult.set(res.data);

        const examProgress = (res.data?.progress ?? null) as ExamProgressPayload | null;
        if (typeof examProgress?.progress === 'number') {
          this.serverProgress.set(examProgress.progress);
        }
        if (examProgress?.certificate_id) {
          this.certificateId.set(examProgress.certificate_id);
        }
        if (res.data?.passed) {
          const updated = new Set(this.completedContents());
          updated.add(examId);
          this.completedContents.set(updated);
        }
      },
      error: () => {
        this.submittingExam.set(false);
        this.toastService.show('No pudimos enviar el examen. Intentá nuevamente.', 'error');
      },
    });
  }

  formatTimer(seconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(safeSeconds / 60);
    const rest = safeSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${rest.toString().padStart(2, '0')}`;
  }

  // --- Utilidades ---

  private clearExamTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private get storage(): Storage | null {
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  private resolveAssetUrl(url: string | null | undefined): string | null {
    const trimmed = (url ?? '').trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http') || trimmed.startsWith('/')) {
      return trimmed;
    }
    return `/${trimmed}`;
  }

  /** Compatibilidad con la plantilla anterior. */
  getImageSrc(url: string | null | undefined): string {
    return this.resolveAssetUrl(url) ?? DEFAULT_COURSE_IMAGE;
  }

  private clampPercent(value: number): number {
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  private buildDescriptionBlocks(raw: string | null | undefined): string[] {
    const text = (raw ?? '').replace(/\r\n/g, '\n').trim();
    if (!text) return [];

    const blocks: string[] = [];
    const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);

    for (const paragraph of paragraphs) {
      const lines = paragraph
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);

      if (lines.length > 1) {
        blocks.push(...lines);
        continue;
      }
      if (paragraph.length <= MAX_BLOCK_LENGTH) {
        blocks.push(paragraph);
        continue;
      }
      blocks.push(...this.splitSentences(paragraph));
    }

    return blocks.slice(0, MAX_DESCRIPTION_BLOCKS);
  }

  private splitSentences(paragraph: string): string[] {
    const sentences = paragraph.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [paragraph];
    const chunks: string[] = [];
    let current = '';

    for (const sentence of sentences) {
      if (current && (current + sentence).trim().length > MAX_BLOCK_LENGTH) {
        chunks.push(current.trim());
        current = sentence;
      } else {
        current += sentence;
      }
    }
    if (current.trim()) {
      chunks.push(current.trim());
    }
    return chunks;
  }

  private describeError(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    if (typeof error === 'string' && error.trim()) return error;
    const message = (error as { message?: unknown } | null)?.message;
    if (typeof message === 'string' && message.trim()) return message;
    return 'No pudimos cargar el aula virtual. Revisá tu conexión e intentá de nuevo.';
  }
}
