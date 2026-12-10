import {
  Component,
  inject,
  OnInit,
  signal,
  effect,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import {
  CoursesService,
  Course,
  Module,
  CourseExamQuestion,
} from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { ModuleContent } from '@app/admin/courses/materials/admin-course-materials-page';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { ToastService } from '@app/shared/services/toast.service';
import { AcademySubscriptionService } from '@app/core/services/academy-subscription.service';
import { MembershipCheckResult } from '@app/features/courses/domain/entities/academy-subscription.entity';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { EnrollmentStatusCalculator } from '@app/features/courses/domain/services/enrollment-status.calculator';
import { EffectiveEnrollmentStatus } from '@app/features/courses/domain/entities/course.entity';

@Component({
  selector: 'app-student-campus-page',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './student-campus-page.html',
})
export class StudentCampusPage implements OnInit {
  private route = inject(ActivatedRoute);
  private coursesService = inject(CoursesService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private academySubscriptionService = inject(AcademySubscriptionService);
  private supabase = inject(SUPABASE_CLIENT);
  enrollmentEffectiveStatus = signal<EffectiveEnrollmentStatus | null>(null);

  loading = signal(true);
  course = signal<Course | null>(null);
  modules = signal<Module[]>([]);
  moduleContentsMap: Record<string, ModuleContent[]> = {};

  hasAccess = signal(false);
  isGracePeriod = signal(false);
  isBlocked = signal(false);
  isSubscribing = signal(false);
  membershipCheck = signal<MembershipCheckResult | null>(null);

  // Progress state
  progress = signal<number>(0);
  completedContents = signal<Set<string>>(new Set());
  certificateId = signal<string | null>(null);
  markingCompleted = signal<Record<string, boolean>>({});

  isAuthor = signal(false);
  isAdmin = signal(false);

  // Exam state
  activeExam: ModuleContent | null = null;
  activeExamQuestions = signal<CourseExamQuestion[]>([]);
  activeExamAnswers: Record<string, number> = {};
  examLoading = signal(false);
  submittingExam = signal(false);
  examResult = signal<{ score: number; passed: boolean; correct_answers: number; total_questions: number; progress?: unknown } | null>(null);
  examTimeRemaining = signal<number | null>(null);
  private timerInterval: ReturnType<typeof setInterval> | null = null;

  ngOnInit() {
    const slug = this.route.snapshot.paramMap.get('slug');
    if (slug) {
      this.loadCourseData(slug);
    } else {
      this.loading.set(false);
    }
  }

  async loadCourseData(slug: string) {
    this.loading.set(true);

    // 1. Get Course details
    this.coursesService.getCourseBySlug(slug).subscribe(async (res) => {
      if (!res.data) {
        this.loading.set(false);
        return;
      }
      this.course.set(res.data);
      const courseId = res.data.id;

      const profile = this.authService.getCurrentProfile();
      if (profile && res.data.author_id === profile.id) {
        this.isAuthor.set(true);
      }

      // 2. Validate Access â€” check role and enrollment directly
      let accessConfirmed = false;

      // 2a. Admins and staff always have access (Verified profile role check)
      const userSession = await this.authService.getSession();
      const verifiedProfile = this.authService.getCurrentProfile();
      const userRole = verifiedProfile?.role;
      if (
        userRole &&
        ['admin', 'staff', 'super_admin', 'tenant_owner'].includes(userRole)
      ) {
        accessConfirmed = true;
        this.isAdmin.set(true);
      }

      // 2b. Course author always has access
      if (this.isAuthor()) {
        accessConfirmed = true;
      }

      // 2c. For regular students: check enrollment & calculate effective status (5.2)
      if (!accessConfirmed) {
        const userEmail = (userSession?.user?.email || profile?.email || '').trim().toLowerCase();
        const userId = userSession?.user?.id || profile?.id;
        if (userEmail || userId) {
          let q = this.supabase
            .from('course_enrollments')
            .select('id, status, payment_plan_status, next_due_date, agreed_price, installments_count, installment_amount, installments_paid')
            .eq('course_id', courseId)
            .in('status', ['confirmed', 'in_progress', 'completed']);

          if (userEmail && userId) {
            q = q.or(`email.ilike.${userEmail},user_id.eq.${userId}`);
          } else if (userId) {
            q = q.eq('user_id', userId);
          } else {
            q = q.ilike('email', userEmail);
          }

          const { data: enrollmentData } = await q.limit(1).maybeSingle();
          if (enrollmentData) {
            accessConfirmed = true;

            if (!this.isAdmin() && !this.isAuthor()) {
              const effectiveStatus = EnrollmentStatusCalculator.calculate(
                enrollmentData.payment_plan_status || enrollmentData.status,
                enrollmentData.next_due_date
              );
              this.enrollmentEffectiveStatus.set(effectiveStatus);

              if (effectiveStatus === 'grace_period') {
                this.isGracePeriod.set(true);
              } else if (effectiveStatus === 'suspended' || effectiveStatus === 'pending_payment') {
                this.isBlocked.set(true);
              }
            }
          }
        }
      }

      this.hasAccess.set(accessConfirmed);

      // 3. Load modules and their contents (for enrolled/authorized users)
      this.coursesService
        .getModulesByCourseId(courseId)
        .subscribe(async (modulesRes) => {
          if (modulesRes.data) {
            this.modules.set(modulesRes.data);

            // Lazy blocking: only load contents if user has access AND is not blocked (5.2)
            if (accessConfirmed && !this.isBlocked()) {
              for (const mod of modulesRes.data) {
                // Only fetch contents for unlocked modules (or for admins/authors)
                const shouldLoad =
                  this.isModuleUnlocked(mod) || this.isAuthor() || this.isAdmin();
                if (!shouldLoad) continue;
                try {
                  const contentsRes = await firstValueFrom(
                    this.coursesService.getModuleContents(mod.id!)
                  );
                  if (contentsRes?.data) {
                    this.moduleContentsMap[mod.id!] = contentsRes.data;
                  }
                } catch (e) {
                  console.error('Error loading contents for module', mod.id, e);
                }
              }
            }

            // Fetch progress
            this.coursesService
              .getCourseProgress(courseId)
              .subscribe((progressRes) => {
                if (progressRes.data) {
                  this.progress.set(progressRes.data.progress);
                  this.completedContents.set(
                    new Set(progressRes.data.completed_contents),
                  );
                  this.certificateId.set(
                    progressRes.data.certificate_id || null,
                  );
                }
                this.loading.set(false);
              });
          } else {
            this.loading.set(false);
          }
        });
    });
  }

  getImageSrc(url: string | null | undefined): string {
    if (!url) return '/assets/img/cursos/1.jpg';
    if (url.startsWith('http') || url.startsWith('/')) {
      return url;
    }
    return '/' + url;
  }

  /** Returns true if the module is currently accessible to students */
  isModuleUnlocked(mod: Module | null | undefined): boolean {
    if (!mod) return false;
    if (this.isBlocked()) return false;
    // 1. If unlock_date is specified and in the future, it is locked
    if (mod.unlock_date && new Date(mod.unlock_date) > new Date()) {
      return false;
    }

    // 2. If course unlock strategy is SEQUENTIAL, check if prior module is fully completed
    const currentCourse = this.course();
    if (currentCourse?.unlock_strategy === 'SEQUENTIAL') {
      const allMods = this.modules();
      const currentIndex = allMods.findIndex((m) => m.id === mod.id);
      if (currentIndex > 0) {
        const prevMod = allMods[currentIndex - 1];
        const prevContents = this.moduleContentsMap[prevMod.id!];
        if (prevContents && prevContents.length > 0) {
          const completed = this.completedContents();
          const allPrevCompleted = prevContents.every((c) => completed.has(c.id!));
          if (!allPrevCompleted) {
            return false;
          }
        }
      }
    }

    return true;
  }

  /** Formats an ISO date string to a human-readable date (es-AR locale) */
  formatUnlockDate(iso: string | null | undefined): string {
    if (!iso) return '';
    return new Date(iso).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatTimer(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  getTypeLabel(type: string): string {
    switch (type) {
      case 'video':
        return 'Video Clase';
      case 'document':
        return 'Material de Estudio';
      case 'link':
        return 'Enlace Externo';
      case 'text':
        return 'Lectura';
      case 'exam':
        return 'Examen';
      default:
        return 'Recurso';
    }
  }

  markContentAsCompleted(contentId: string, event: Event) {
    event.preventDefault();
    event.stopPropagation();
    if (this.isBlocked()) {
      this.toastService.show('Tu membresÃ­a estÃ¡ vencida o suspendida. Renueva tu membresÃ­a para continuar.', 'error');
      return;
    }
    if (this.completedContents().has(contentId)) return;

    this.markingCompleted.update((v) => ({ ...v, [contentId]: true }));
    this.coursesService.markContentCompleted(contentId).subscribe((res) => {
      this.markingCompleted.update((v) => ({ ...v, [contentId]: false }));
      if (!res.error && res.data) {
        this.progress.set(res.data.progress);
        const newSet = new Set(this.completedContents());
        newSet.add(contentId);
        this.completedContents.set(newSet);
        if (res.data.certificate_id) {
          this.certificateId.set(res.data.certificate_id);
        }
      }
    });
  }

  payMembership() {
    this.isSubscribing.set(true);
    this.academySubscriptionService.createSubscriptionPreference({
      backUrl: typeof window !== 'undefined' ? window.location.href.split('?')[0] : undefined
    }).subscribe({
      next: (res) => {
        this.isSubscribing.set(false);
        if (res.success && res.init_point) {
          if (typeof window !== 'undefined') {
            window.location.href = res.init_point;
          }
        } else {
          this.toastService.show(res.error || 'Error al conectar con Mercado Pago', 'error');
        }
      },
      error: () => {
        this.isSubscribing.set(false);
        this.toastService.show('Error al iniciar suscripciÃ³n', 'error');
      }
    });
  }

  // --- Exam Logic ---

  openExam(resource: ModuleContent) {
    if (this.isBlocked()) {
      this.toastService.show('Tu membresÃ­a estÃ¡ vencida o suspendida. Renueva tu membresÃ­a para continuar.', 'error');
      return;
    }
    this.activeExam = resource;
    this.examResult.set(null);
    this.activeExamAnswers = {};
    this.examLoading.set(true);

    // Restore saved answers from localStorage if any
    try {
      const savedAnswers = localStorage.getItem(`exam_answers_${resource.id}`);
      if (savedAnswers) {
        this.activeExamAnswers = JSON.parse(savedAnswers);
      }
    } catch (e) {
      console.warn('Could not restore saved exam answers', e);
    }

    // Timer setup
    const timeLimitMinutes = (resource.metadata as { time_limit_minutes?: number } | undefined)?.time_limit_minutes || 15;
    const totalSeconds = timeLimitMinutes * 60;
    const storageKey = `exam_start_${resource.id}`;
    let startTime = Number(localStorage.getItem(storageKey));
    if (!startTime || isNaN(startTime)) {
      startTime = Date.now();
      localStorage.setItem(storageKey, String(startTime));
    }

    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const remaining = Math.max(0, totalSeconds - elapsed);
    this.examTimeRemaining.set(remaining);

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }

    if (remaining <= 0) {
      this.toastService.show('El tiempo para este examen ha expirado.', 'info');
    } else {
      this.timerInterval = setInterval(() => {
        const curr = this.examTimeRemaining();
        if (curr === null || curr <= 1) {
          if (this.timerInterval) clearInterval(this.timerInterval);
          this.examTimeRemaining.set(0);
          this.toastService.show('Â¡Tiempo agotado! Enviando examen automÃ¡ticamente...', 'info');
          this.submitExam();
        } else {
          this.examTimeRemaining.set(curr - 1);
        }
      }, 1000);
    }

    this.coursesService.getExamQuestions(resource.id!).subscribe((res) => {
      this.examLoading.set(false);
      this.activeExamQuestions.set(res.data || []);
    });
  }

  onAnswerChange(questionId: string, optionIndex: number) {
    this.activeExamAnswers[questionId] = optionIndex;
    if (this.activeExam?.id) {
      try {
        localStorage.setItem(`exam_answers_${this.activeExam.id}`, JSON.stringify(this.activeExamAnswers));
      } catch (e) {
        console.warn('Could not save exam answers', e);
      }
    }
  }

  closeExam() {
    if (this.submittingExam()) return;
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    this.activeExam = null;
  }

  submitExam() {
    if (!this.activeExam) return;

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    const questions = this.activeExamQuestions();
    const timeRemaining = this.examTimeRemaining();
    // Only check if all answered if time hasn't expired
    if (timeRemaining !== 0) {
      for (const q of questions) {
        if (this.activeExamAnswers[q.id] === undefined) {
          this.toastService.show(
            'Por favor, responde a todas las preguntas antes de entregar el examen.',
            'info'
          );
          return;
        }
      }
    }

    this.submittingExam.set(true);

    const payload = Object.keys(this.activeExamAnswers).map((qId) => ({
      question_id: qId,
      selected_index: this.activeExamAnswers[qId],
    }));

    const examId = this.activeExam.id!;

    this.coursesService
      .submitExam(examId, payload)
      .subscribe((res) => {
        this.submittingExam.set(false);
        // Clean up storage
        localStorage.removeItem(`exam_start_${examId}`);
        localStorage.removeItem(`exam_answers_${examId}`);

        if (res.error) {
          const errMsg = typeof res.error === 'string' ? res.error : (res.error as { message?: string })?.message || 'Error desconocido';
          this.toastService.show('Error al enviar el examen: ' + errMsg, 'error');
        } else {
          this.examResult.set(res.data);
          const data = res.data as { progress?: { progress: number; certificate_id?: string } } | null;
          // Update progress if passed
          if (data?.progress) {
            this.progress.set(data.progress.progress);
            const newSet = new Set(this.completedContents());
            newSet.add(examId);
            this.completedContents.set(newSet);
            if (data.progress.certificate_id) {
              this.certificateId.set(data.progress.certificate_id);
            }
          }
        }
      });
  }
}
