import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  computed,
  ChangeDetectorRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { CoursesService, Course } from '@app/core/services/courses.service';
import { LoggerService } from '@app/core/services/logger.service';
import {
  CertificatesService,
  Certificate,
} from '@app/features/courses/application/services/certificates.service';
import { ToastService } from '@app/shared/services/toast.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import {
  UiBadgeComponent,
  UiButtonComponent,
  UiCardComponent,
  UiEmptyStateComponent,
  UiMetricCardComponent,
  UiSkeletonComponent,
} from '@app/shared/ui';
import {
  AcademyCourseCardComponent,
  CourseCardDensity,
} from './components/academy-course-card.component';

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return 'Error desconocido';
}

@Component({
  selector: 'app-admin-courses-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    UiButtonComponent,
    UiBadgeComponent,
    UiCardComponent,
    UiEmptyStateComponent,
    UiMetricCardComponent,
    UiSkeletonComponent,
    AcademyCourseCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './admin-courses-page.html',
})
export class AdminCoursesPage implements OnInit {
  private coursesService = inject(CoursesService);
  private certificatesService = inject(CertificatesService);
  private toastService = inject(ToastService);
  private supabase = inject(SUPABASE_CLIENT);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private logger = inject(LoggerService);
  private destroyRef = inject(DestroyRef);

  courses = signal<Course[]>([]);
  certificates = signal<Certificate[]>([]);
  loading = signal(true);
  certificatesLoading = signal(false);
  activeTab = signal<'activos' | 'pendientes' | 'certificados'>('activos');
  courseSearchQuery = signal('');
  courseDensity = signal<CourseCardDensity>('comfortable');

  // Pagination State
  currentPage = signal(1);
  pageSize = signal(6);

  // Dashboards computed metrics
  activeCoursesCount = computed(
    () => this.courses().filter((c) => c.is_active === true).length,
  );
  pendingCoursesCount = computed(
    () => this.courses().filter((c) => c.is_active !== true).length,
  );
  certificatesCount = computed(() => this.certificates().length);
  validCertificatesCount = computed(
    () => this.certificates().filter((c) => c.status !== 'revoked').length,
  );
  revokedCertificatesCount = computed(
    () => this.certificates().filter((c) => c.status === 'revoked').length,
  );

  filteredCourses = computed(() => {
    const tab = this.activeTab();
    const query = this.courseSearchQuery().trim().toLowerCase();

    const byTab =
      tab === 'pendientes'
        ? this.courses().filter((c) => c.is_active !== true)
        : this.courses().filter((c) => c.is_active === true);

    if (!query) return byTab;

    return byTab.filter(
      (c) =>
        c.title.toLowerCase().includes(query) ||
        c.slug.toLowerCase().includes(query) ||
        (c.level && c.level.toLowerCase().includes(query)),
    );
  });

  copyCertificateId(id: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(id).then(() => {
        this.toastService.show('ID de certificado copiado al portapapeles', 'info');
      });
    }
  }

  paginatedCourses = computed(() => {
    const list = this.filteredCourses();
    const start = (this.currentPage() - 1) * this.pageSize();
    return list.slice(start, start + this.pageSize());
  });

  totalPages = computed(() =>
    Math.ceil(this.filteredCourses().length / this.pageSize()),
  );

  totalMonthlyRevenue = computed(() =>
    this.courses().reduce(
      (sum, c) => sum + (c.is_active ? Number(c.price || 0) : 0),
      0,
    ),
  );

  leadsCount = signal<number>(0);
  monthlyPotentialRevenue = signal<number>(0);

  ngOnInit() {
    const initialTab = this.route.snapshot.queryParamMap.get('tab');
    if (initialTab === 'certificados' || initialTab === 'pendientes') {
      this.activeTab.set(initialTab);
    }
    this.loadCourses();
    this.loadCertificates();
    this.loadAcademyMetrics();
    this.watchCourseChanges();
  }

  private watchCourseChanges(): void {
    this.coursesService
      .watchCourseChanges()
      .pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        this.logger.debug('Course change detected; reloading admin catalog', event.type);
        this.loadCourses({ silent: true });
      });
  }

  async loadAcademyMetrics() {
    try {
      const { count, error } = await this.supabase
        .from('course_enrollments')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending');

      this.leadsCount.set(error ? 0 : (count ?? 0));

      const { data: enrollments, error: enrErr } = await this.supabase
        .from('course_enrollments')
        .select('installment_amount, payment_plan_status')
        .eq('status', 'confirmed')
        .not('payment_plan_status', 'in', '("cancelled","scholarship")');

      if (!enrErr && enrollments) {
        const total = enrollments.reduce(
          (sum: number, e: { installment_amount?: number | null }) =>
            sum + Number(e.installment_amount || 0),
          0,
        );
        this.monthlyPotentialRevenue.set(total);
      } else {
        this.monthlyPotentialRevenue.set(0);
      }
    } catch {
      this.leadsCount.set(0);
      this.monthlyPotentialRevenue.set(0);
    } finally {
      this.cdr.markForCheck();
    }
  }

  loadCourses(options: { silent?: boolean } = {}): void {
    const { silent = false } = options;
    if (!silent) {
      this.loading.set(true);
    }

    this.coursesService.getCourses({ includeInactive: true }).subscribe({
      next: (response: { data: Course[]; error: unknown }) => {
        if (response.error) {
          this.logger.error('Error loading courses', response.error);
          if (!silent) {
            this.toastService.show('No se pudieron cargar los cursos.', 'error');
          }
        } else {
          this.courses.set(response.data ?? []);
        }
        if (!silent) {
          this.loading.set(false);
        }
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.logger.error('Error loading courses', err);
        if (!silent) {
          this.loading.set(false);
          this.toastService.show('No se pudieron cargar los cursos.', 'error');
        }
        this.cdr.markForCheck();
      },
    });
  }

  async loadCertificates() {
    this.certificatesLoading.set(true);
    try {
      const data = await this.certificatesService.getAllCertificatesAdmin();
      this.certificates.set(data);
    } catch (err: unknown) {
      this.logger.warn(
        '[AdminCoursesPage] Could not load certificates',
        describeError(err),
      );
    } finally {
      this.certificatesLoading.set(false);
      this.cdr.markForCheck();
    }
  }

  /**
   * 1-Click Revoke Certificate Action
   */
  async revokeCertificate(cert: Certificate) {
    const confirmed = confirm(
      `¿Estás seguro de REVOCAR el certificado de ${cert.student_name}?\n\n` +
        `Curso: ${cert.course?.title || cert.course_id}\n` +
        `ID: ${cert.id}\n\n` +
        `El certificado perderá su validez técnica y la URL pública (/academy/verify/${cert.id}) ` +
        `mostrará "❌ Certificado Inválido" de inmediato.`,
    );

    if (!confirmed) return;

    const res = await this.certificatesService.revokeCertificateById(
      cert.id,
      'Revocado desde Panel Admin',
    );
    if (res.success) {
      this.certificates.update((list) =>
        list.map((c) => (c.id === cert.id ? { ...c, status: 'revoked' as const } : c)),
      );
      this.toastService.show(
        `Certificado de ${cert.student_name} revocado. Verificación pública invalidada.`,
        'info',
      );
      this.cdr.markForCheck();
    } else {
      this.toastService.show(
        `Error al revocar: ${describeError(res.error)}`,
        'error',
      );
    }
  }

  /**
   * 1-Click Reactivate Certificate Action
   */
  async reactivateCertificate(cert: Certificate) {
    const confirmed = confirm(
      `¿Deseas REACTIVAR el certificado de ${cert.student_name}?\n` +
        `Volverá a mostrarse como "✅ Certificado Válido" en el portal público.`,
    );

    if (!confirmed) return;

    const res = await this.certificatesService.reactivateCertificateById(cert.id);
    if (res.success) {
      this.certificates.update((list) =>
        list.map((c) => (c.id === cert.id ? { ...c, status: 'valid' as const } : c)),
      );
      this.toastService.show(
        `Certificado de ${cert.student_name} reactivado exitosamente.`,
        'success',
      );
      this.cdr.markForCheck();
    } else {
      this.toastService.show(
        `Error al reactivar: ${describeError(res.error)}`,
        'error',
      );
    }
  }

  async approveCourse(course: Course) {
    if (!confirm(`¿Aprobar y publicar el curso "${course.title}"?`)) return;

    try {
      const { data, error } = await firstValueFrom(
        this.coursesService.updateCourse(course.id, { is_active: true }),
      );

      if (error || !data) {
        throw error ?? new Error('No se pudo actualizar el curso');
      }

      this.courses.update((current) =>
        current.map((c) =>
          c.id === course.id ? ({ ...c, ...data, is_active: true } as Course) : c,
        ),
      );
      this.toastService.show(
        `Curso "${course.title}" publicado en /academy.`,
        'success',
      );
      this.cdr.markForCheck();
    } catch (err: unknown) {
      this.logger.error(`Error approving course ${course.id}`, err);
      this.toastService.show(
        `Error al aprobar: ${describeError(err)}`,
        'error',
      );
    }
  }

  deleteCourse(course: Course) {
    const action = course.is_active === true ? 'eliminar' : 'rechazar';
    if (!confirm(`¿Estás seguro de ${action} el curso "${course.title}"?`)) return;

    this.coursesService.deleteCourse(course.id).subscribe({
      next: (response) => {
        if (response.error) {
          this.logger.error(`Error deleting course ${course.id}`, response.error);
          this.toastService.show(
            `Error al ${action} el curso: ${describeError(response.error)}`,
            'error',
          );
          return;
        }
        this.courses.update((current) =>
          current.filter((c) => c.id !== course.id),
        );
        this.toastService.show(
          `Curso "${course.title}" ${action === 'rechazar' ? 'rechazado' : 'eliminado'}.`,
          'success',
        );
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.logger.error(`Error deleting course ${course.id}`, err);
        this.toastService.show(
          `Error al ${action} el curso: ${describeError(err)}`,
          'error',
        );
      },
    });
  }

  handleImageError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img) img.src = '/assets/img/cursos/1.jpg';
  }

  getImageSrc(url: string | null | undefined): string {
    if (!url) return 'assets/img/cursos/1.jpg';
    if (url.startsWith('http') || url.startsWith('/')) {
      return url;
    }
    return '/' + url;
  }
}
