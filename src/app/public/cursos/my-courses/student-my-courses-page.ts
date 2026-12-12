import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { firstValueFrom } from 'rxjs';
import { CoursesService } from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { CourseRepository } from '@app/features/courses/domain/repositories/course.repository';
import {
  Course,
  StudentEnrollment,
  EffectiveEnrollmentStatus
} from '@app/features/courses/domain/entities/course.entity';
import { SeoService } from '@app/core/services/seo.service';
import {
  CertificatesService,
  Certificate
} from '@app/features/courses/application/services/certificates.service';
import { ToastService } from '@app/shared/services/toast.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { EnrollmentStatusCalculator } from '@app/features/courses/domain/services/enrollment-status.calculator';
import { UserProfile } from '@app/shared/interfaces/user.interface';

type LoadState = 'loading' | 'ready' | 'error';
type InstructorLoadState = 'idle' | 'loading' | 'ready' | 'error';

interface ResolvedIdentity {
  userId: string;
  email: string;
  profile: UserProfile | null;
}

/** Datos ya validados y listos para pintar: la plantilla no calcula nada. */
export interface InstallmentView {
  paid: number;
  total: number;
  progress: number;
  nextNumber: number | null;
}

export interface CertificateView {
  downloadUrl: string | null;
  verifyId: string | null;
}

export interface EnrollmentCardView {
  id: string;
  /** Inscripción original, necesaria para operaciones (registrar pago). */
  enrollment: StudentEnrollment;
  course: NonNullable<StudentEnrollment['course']> & { title: string };
  status: EffectiveEnrollmentStatus;
  badgeClass: string;
  badgeLabel: string;
  statusNote: string | null;
  installment: InstallmentView | null;
  nextDueLabel: string;
  certificate: CertificateView | null;
  canEnterClassroom: boolean;
  canRegisterPayment: boolean;
  isScholarship: boolean;
}

@Component({
  selector: 'app-student-my-courses-page',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, A11yModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './student-my-courses-page.html'
})
export class StudentMyCoursesPage implements OnInit {
  private readonly coursesService = inject(CoursesService);
  private readonly authService = inject(AuthService);
  private readonly courseRepo = inject(CourseRepository);
  private readonly seoService = inject(SeoService);
  private readonly certificatesService = inject(CertificatesService);
  private readonly toastService = inject(ToastService);
  private readonly supabase = inject(SUPABASE_CLIENT);

  /** Estados que habilitan el aula virtual. Cualquier otro se considera sin acceso. */
  private static readonly CLASSROOM_ALLOWED = new Set<EffectiveEnrollmentStatus>([
    'active',
    'grace_period',
    'scholarship',
    'completed'
  ]);

  /** Estados que admiten registrar un comprobante de pago. */
  private static readonly PAYMENT_ALLOWED = new Set<EffectiveEnrollmentStatus>([
    'active',
    'grace_period',
    'pending_payment',
    'suspended'
  ]);

  private static readonly ADMIN_ROLES = new Set<string>(['admin', 'super_admin', 'tenant_owner']);

  private static readonly MAX_INSTRUCTOR_CARDS = 6;

  readonly courseCards = signal<EnrollmentCardView[]>([]);
  readonly authoredCourses = signal<Course[]>([]);

  readonly studentState = signal<LoadState>('loading');
  readonly instructorState = signal<InstructorLoadState>('idle');

  readonly loadError = signal<string | null>(null);
  readonly instructorError = signal<string | null>(null);
  readonly incompleteEnrollments = signal(0);
  readonly certificatesUnavailable = signal(false);
  readonly identityMissing = signal(false);

  readonly activeTab = signal<'estudios' | 'instructor'>('estudios');

  readonly isInstructor = signal(false);
  readonly isAdmin = signal(false);
  readonly canAccessInstructorPortal = computed(() => this.isInstructor() || this.isAdmin());

  readonly visibleAuthoredCourses = computed(() =>
    this.authoredCourses().slice(0, StudentMyCoursesPage.MAX_INSTRUCTOR_CARDS)
  );
  readonly authoredCoursesTotal = computed(() => this.authoredCourses().length);
  readonly authoredCoursesTruncated = computed(
    () => this.authoredCoursesTotal() > StudentMyCoursesPage.MAX_INSTRUCTOR_CARDS
  );

  /** Compatibilidad: `loading` se mantiene como alias del estado del alumno. */
  readonly loading = computed(() => this.studentState() === 'loading');

  readonly showPayModal = signal(false);
  readonly selectedEnrollmentForPay = signal<StudentEnrollment | null>(null);
  readonly selectedProofFile = signal<File | null>(null);
  readonly proofFileError = signal<string | null>(null);
  readonly proofAmountError = signal<string | null>(null);
  readonly proofAmount = signal<number>(0);
  readonly proofNotes = signal<string>('');
  readonly isSubmittingProof = signal(false);

  readonly selectedInstallment = computed(() => {
    const selected = this.selectedEnrollmentForPay();
    return selected ? this.buildInstallmentView(selected) : null;
  });

  readonly suggestedAmount = computed(() => {
    const selected = this.selectedEnrollmentForPay();
    return selected ? this.getInstallmentAmount(selected) : 0;
  });

  private readonly identity = signal<ResolvedIdentity | null>(null);

  /**
   * Límite de interfaz. Debe coincidir con el límite configurado en Supabase
   * Storage y validarse también en el servidor.
   */
  readonly maxProofSizeMb = 5;
  private readonly maxProofSizeBytes = this.maxProofSizeMb * 1024 * 1024;

  /** Reglas de archivo: la extensión y el MIME deben coincidir entre sí. */
  private readonly proofFileRules: ReadonlyArray<{ extension: RegExp; mime: string }> = [
    { extension: /\.pdf$/i, mime: 'application/pdf' },
    { extension: /\.jpe?g$/i, mime: 'image/jpeg' },
    { extension: /\.png$/i, mime: 'image/png' }
  ];

  async ngOnInit(): Promise<void> {
    this.seoService.setPageData({
      title: 'Mis Cursos',
      description: 'Accedé a tus cursos matriculados y gestioná tu aprendizaje en Arecofix Academy.',
      imageUrl: 'https://arecofix.com.ar/assets/img/cursos/academy/academy.jpg'
    });

    const identity = await this.resolveIdentity();

    if (!identity) {
      this.identityMissing.set(true);
      this.studentState.set('error');
      this.loadError.set('No pudimos identificar tu sesión. Volvé a iniciar sesión para ver tus cursos.');
      return;
    }

    this.identity.set(identity);
    this.applyPermissions(identity.profile);

    await Promise.all([
      this.loadMyCourses(identity.email, identity.userId),
      this.loadInstructorCourses(identity)
    ]);
  }

  /**
   * Resuelve la identidad autenticada esperando a que el perfil termine de
   * cargar. `getCurrentProfile()` es sincrónico y puede devolver `null` si la
   * sesión se hidrató pero el perfil todavía no llegó.
   */
  private async resolveIdentity(): Promise<ResolvedIdentity | null> {
    try {
      const state = await this.authService.waitForAuth();
      const session = state.session ?? (await this.authService.getSession());
      const user = state.user ?? session?.user ?? (await this.authService.getUser());

      if (!user?.id) {
        return null;
      }

      let profile = state.profile ?? this.authService.getCurrentProfile();
      if (!profile) {
        profile = await this.authService.getUserProfile(user.id);
      }

      return {
        userId: user.id,
        email: (user.email ?? profile?.email ?? '').trim().toLowerCase(),
        profile
      };
    } catch (error) {
      console.error('Error resolving student identity:', error);
      return null;
    }
  }

  private applyPermissions(profile: UserProfile | null): void {
    const role = profile?.role ?? null;
    this.isInstructor.set(role === 'instructor');
    this.isAdmin.set(!!role && StudentMyCoursesPage.ADMIN_ROLES.has(role));

    // Si el usuario no puede ver el portal docente, la pestaña no debe quedar abierta.
    if (!this.canAccessInstructorPortal() && this.activeTab() === 'instructor') {
      this.activeTab.set('estudios');
    }
  }

  /**
   * Carga las inscripciones del alumno. La promesa resuelve cuando termina todo
   * el procesamiento (inscripciones + certificados + estado de cada tarjeta).
   */
  async loadMyCourses(email?: string, userId?: string): Promise<void> {
    const resolvedEmail = (email ?? this.identity()?.email ?? '').trim().toLowerCase();
    const resolvedUserId = userId ?? this.identity()?.userId;

    if (!resolvedUserId) {
      this.studentState.set('error');
      this.loadError.set('No pudimos identificar tu sesión. Volvé a iniciar sesión.');
      return;
    }

    this.studentState.set('loading');
    this.loadError.set(null);
    this.certificatesUnavailable.set(false);

    try {
      const response = await firstValueFrom(
        this.coursesService.getUserEnrolledCourses(resolvedEmail, resolvedUserId)
      );

      if (response?.error) {
        throw response.error;
      }

      const received = response?.data ?? [];
      const relevants = received.filter(enrollment => !!enrollment.course);
      this.incompleteEnrollments.set(received.length - relevants.length);

      let certificateMap = new Map<string, Certificate>();
      if (resolvedEmail) {
        try {
          certificateMap = this.buildCertificateMap(
            await this.certificatesService.getStudentCertificates(resolvedEmail)
          );
        } catch (error) {
          console.error('Error loading certificates:', error);
          this.certificatesUnavailable.set(true);
        }
      }

      this.courseCards.set(
        relevants.map(enrollment => this.buildCard(enrollment, certificateMap))
      );
      this.studentState.set('ready');
    } catch (error) {
      console.error('Error retrieving enrolled courses:', error);
      this.courseCards.set([]);
      this.loadError.set(
        'No pudimos recuperar tus cursos. Revisá tu conexión e intentá nuevamente.'
      );
      this.studentState.set('error');
    }
  }

  async loadInstructorCourses(identity?: ResolvedIdentity | null): Promise<void> {
    const resolved = identity ?? this.identity();
    if (!resolved || !this.canAccessInstructorPortal()) {
      this.instructorState.set('idle');
      return;
    }

    this.instructorState.set('loading');
    this.instructorError.set(null);

    try {
      const allCourses = await this.courseRepo.getAll();
      // El instructor administra sus cursos; el administrador ve todo el catálogo.
      const scoped = this.isAdmin()
        ? allCourses
        : allCourses.filter(course => course.author_id === resolved.userId);
      this.authoredCourses.set(scoped);
      this.instructorState.set('ready');
    } catch (error) {
      console.error('Error loading instructor courses:', error);
      this.authoredCourses.set([]);
      this.instructorError.set('No pudimos cargar los cursos del portal docente.');
      this.instructorState.set('error');
    }
  }

  async retryStudentLoad(): Promise<void> {
    const identity = this.identity();
    await this.loadMyCourses(identity?.email, identity?.userId);
  }

  async retryInstructorLoad(): Promise<void> {
    await this.loadInstructorCourses();
  }

  /** Certificados vigentes, uno por curso, priorizando el más reciente emitido. */
  private buildCertificateMap(certificates: Certificate[]): Map<string, Certificate> {
    const map = new Map<string, Certificate>();

    for (const certificate of certificates ?? []) {
      if (!certificate?.id || !certificate.course_id) {
        continue;
      }
      if (certificate.status === 'revoked') {
        continue;
      }

      const current = map.get(certificate.course_id);
      if (!current || this.timestamp(certificate.issued_at) > this.timestamp(current.issued_at)) {
        map.set(certificate.course_id, certificate);
      }
    }

    return map;
  }

  private buildCard(
    enrollment: StudentEnrollment,
    certificateMap: Map<string, Certificate>
  ): EnrollmentCardView {
    const course = enrollment.course as EnrollmentCardView['course'];
    const status = EnrollmentStatusCalculator.calculate(
      enrollment.payment_plan_status || enrollment.status,
      enrollment.next_due_date
    );
    const certificate =
      certificateMap.get(enrollment.course_id) ||
      certificateMap.get(course?.id || '') ||
      null;

    return {
      id: enrollment.id || enrollment.course_id,
      enrollment: { ...enrollment, effective_status: status },
      course,
      status,
      badgeClass: this.getBadgeClass(status),
      badgeLabel: this.getBadgeLabel({ ...enrollment, effective_status: status }),
      statusNote: this.getStatusNote(status),
      installment: this.buildInstallmentView(enrollment),
      nextDueLabel: this.formatDate(enrollment.next_due_date),
      certificate: this.buildCertificateView(certificate, enrollment),
      canEnterClassroom: StudentMyCoursesPage.CLASSROOM_ALLOWED.has(status),
      canRegisterPayment: StudentMyCoursesPage.PAYMENT_ALLOWED.has(status),
      isScholarship: status === 'scholarship'
    };
  }

  private buildCertificateView(
    certificate: Certificate | null,
    enrollment: StudentEnrollment
  ): CertificateView | null {
    const fallback = enrollment.certificate;
    const id = certificate?.id || fallback?.id || null;

    if (!certificate && !fallback) {
      return null;
    }

    const pdfUrl = (certificate?.pdf_url || fallback?.pdf_url || '').trim();
    const downloadUrl = pdfUrl || (id ? `/api/academy/certificates/${id}/pdf` : null);

    return {
      downloadUrl: downloadUrl || null,
      verifyId: id
    };
  }

  private buildInstallmentView(enrollment: StudentEnrollment): InstallmentView | null {
    const total = this.toPositiveInteger(enrollment.installments_count);
    if (!total) {
      return null;
    }

    const paidRaw = this.toNonNegativeInteger(enrollment.installments_paid) ?? 0;
    const paid = Math.min(paidRaw, total);

    return {
      paid,
      total,
      progress: Math.round((paid / total) * 100),
      nextNumber: paid < total ? paid + 1 : null
    };
  }

  private getStatusNote(status: EffectiveEnrollmentStatus): string | null {
    switch (status) {
      case 'grace_period':
        return 'Estás en período de gracia: todavía tenés acceso, regularizá la cuota para evitar la suspensión.';
      case 'suspended':
        return 'El acceso está suspendido hasta que regularices la cuota pendiente.';
      case 'pending_payment':
        return 'Falta registrar el pago para habilitar el acceso completo.';
      case 'cancelled':
      case 'rejected':
        return 'La inscripción no está activa. Escribinos a soporte para revisar tu caso.';
      case 'pending':
        return 'La inscripción está pendiente de aprobación académica.';
      default:
        return null;
    }
  }

  setActiveTab(tab: 'estudios' | 'instructor'): void {
    if (tab === 'instructor' && !this.canAccessInstructorPortal()) {
      return;
    }
    this.activeTab.set(tab);
  }

  /** Navegación de pestañas con teclado (patrón ARIA tabs). */
  onTabKeydown(event: KeyboardEvent): void {
    if (!this.canAccessInstructorPortal()) {
      return;
    }

    const order: Array<'estudios' | 'instructor'> = ['estudios', 'instructor'];
    const currentIndex = order.indexOf(this.activeTab());
    let nextIndex: number | null = null;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % order.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        nextIndex = (currentIndex - 1 + order.length) % order.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = order.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextTab = order[nextIndex];
    this.setActiveTab(nextTab);
    this.focusTab(nextTab);
  }

  private focusTab(tab: 'estudios' | 'instructor'): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.getElementById(`tab-${tab}`)?.focus();
  }

  getBadgeClass(status?: EffectiveEnrollmentStatus): string {
    const base = 'border font-bold shadow-sm';
    switch (status) {
      case 'active':
        return `${base} border-[#4CAA47] bg-[#4CAA47] text-white`;
      case 'grace_period':
        return `${base} border-[#AB5448] bg-[#AB5448] text-white`;
      case 'suspended':
        return `${base} border-[#AB4948] bg-[#AB4948] text-white`;
      case 'pending_payment':
        return `${base} border-[#486EAB] bg-[#486EAB] text-white`;
      case 'completed':
        return `${base} border-[#48AB87] bg-[#48AB87] text-white`;
      case 'scholarship':
        return `${base} border-[#5648AB] bg-[#5648AB] text-white`;
      case 'cancelled':
      case 'rejected':
        return `${base} border-[#AB4948] bg-[#AB4948] text-white`;
      case 'pending':
        return `${base} border-[#486EAB] bg-[#486EAB] text-white`;
      default:
        // Estado no reconocido: se informa, nunca se confunde con uno habilitado.
        return `${base} border-[#1A1A40] bg-[#1A1A40] text-white`;
    }
  }

  getBadgeLabel(enrollment: StudentEnrollment): string {
    switch (enrollment.effective_status) {
      case 'active': {
        const due = this.formatDate(enrollment.next_due_date);
        return due ? `Al día · Vto. ${due}` : 'Al día';
      }
      case 'grace_period': {
        const deadline = EnrollmentStatusCalculator.graceDeadline(enrollment.next_due_date);
        return deadline
          ? `En gracia hasta ${this.formatDate(deadline.toISOString())}`
          : 'En período de gracia';
      }
      case 'suspended':
        return 'Acceso suspendido';
      case 'pending_payment':
        return 'Pendiente de pago';
      case 'completed':
        return 'Curso completado';
      case 'scholarship':
        return 'Becado';
      case 'cancelled':
        return 'Inscripción cancelada';
      case 'rejected':
        return 'Inscripción rechazada';
      case 'pending':
        return 'Inscripción pendiente';
      default:
        return 'Estado por verificar';
    }
  }

  /** Progreso de cuotas, o `null` cuando no hay un plan de cuotas válido. */
  getInstallmentProgress(enrollment: StudentEnrollment): number | null {
    return this.buildInstallmentView(enrollment)?.progress ?? null;
  }

  getInstallmentAmount(enrollment: StudentEnrollment): number {
    const directAmount = Number(enrollment.installment_amount);
    if (Number.isFinite(directAmount) && directAmount > 0) {
      return directAmount;
    }

    const agreedPrice = Number(enrollment.agreed_price) || 0;
    const installments = this.toPositiveInteger(enrollment.installments_count) ?? 1;

    return agreedPrice > 0 ? Math.round(agreedPrice / installments) : 0;
  }

  openPayModal(enrollment?: StudentEnrollment | null): void {
    if (!enrollment) {
      return;
    }

    const status = enrollment.effective_status
      ?? EnrollmentStatusCalculator.calculate(
        enrollment.payment_plan_status || enrollment.status,
        enrollment.next_due_date
      );

    if (!StudentMyCoursesPage.PAYMENT_ALLOWED.has(status)) {
      this.toastService.show(
        'Esta inscripción no admite el registro de un pago en este momento.',
        'error'
      );
      return;
    }

    this.selectedEnrollmentForPay.set({ ...enrollment, effective_status: status });
    this.proofAmount.set(this.getInstallmentAmount(enrollment));
    this.proofNotes.set('');
    this.selectedProofFile.set(null);
    this.proofFileError.set(null);
    this.proofAmountError.set(null);
    this.showPayModal.set(true);
    this.lockDocumentScroll(true);
  }

  closePayModal(): void {
    if (this.isSubmittingProof()) {
      return;
    }
    this.resetPayModal();
  }

  private resetPayModal(): void {
    this.showPayModal.set(false);
    this.selectedEnrollmentForPay.set(null);
    this.selectedProofFile.set(null);
    this.proofFileError.set(null);
    this.proofAmountError.set(null);
    this.proofNotes.set('');
    this.lockDocumentScroll(false);
  }

  private lockDocumentScroll(locked: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.body.style.overflow = locked ? 'hidden' : '';
  }

  onModalBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closePayModal();
    }
  }

  onProofFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;

    this.selectedProofFile.set(null);
    this.proofFileError.set(null);

    if (!file) {
      return;
    }

    const validationError = this.validateProofFile(file);
    if (validationError) {
      this.proofFileError.set(validationError);
      input.value = '';
      return;
    }

    this.selectedProofFile.set(file);
  }

  private validateProofFile(file: File): string | null {
    const rule = this.proofFileRules.find(candidate => candidate.extension.test(file.name));

    if (!rule) {
      return 'El archivo debe ser PDF, JPG o PNG.';
    }

    // Si el navegador informa un MIME, debe coincidir con la extensión.
    // La verificación definitiva (firma real del archivo) corresponde al backend.
    if (file.type && file.type !== rule.mime) {
      return 'La extensión del archivo no coincide con su tipo real.';
    }

    if (file.size <= 0) {
      return 'El archivo seleccionado está vacío.';
    }

    if (file.size > this.maxProofSizeBytes) {
      return `El archivo supera el máximo permitido de ${this.maxProofSizeMb} MB.`;
    }

    return null;
  }

  async copyToClipboard(value: string, label: string): Promise<void> {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('El navegador no permite copiar automáticamente.');
      }
      await navigator.clipboard.writeText(value);
      this.toastService.show(`${label} copiado al portapapeles.`, 'success');
    } catch (error) {
      console.error('Clipboard error:', error);
      this.toastService.show(
        `No pudimos copiar el ${label.toLowerCase()}. Seleccionalo y copialo manualmente.`,
        'error'
      );
    }
  }

  async submitProof(): Promise<void> {
    if (this.isSubmittingProof()) {
      return;
    }

    const selected = this.selectedEnrollmentForPay();
    const file = this.selectedProofFile();

    if (!selected) {
      this.toastService.show('No encontramos la inscripción asociada al pago.', 'error');
      return;
    }

    if (!selected.id) {
      this.toastService.show('No encontramos la inscripción asociada al pago.', 'error');
      return;
    }

    if (!file) {
      this.toastService.show('Seleccioná el archivo de comprobante.', 'error');
      return;
    }

    const fileError = this.validateProofFile(file);
    if (fileError) {
      this.proofFileError.set(fileError);
      return;
    }

    const amount = Number(this.proofAmount());
    if (!Number.isFinite(amount) || amount <= 0) {
      this.proofAmountError.set('Ingresá un importe válido mayor a cero.');
      return;
    }
    this.proofAmountError.set(null);

    this.isSubmittingProof.set(true);
    let storagePath: string | null = null;

    try {
      // La identidad del pago sale siempre de la sesión autenticada.
      const session = await this.authService.getSession();
      const userId = session?.user?.id;

      if (!userId) {
        this.toastService.show(
          'Tu sesión expiró. Volvé a iniciar sesión para enviar el comprobante.',
          'error'
        );
        return;
      }

      if (!this.enrollmentBelongsToUser(selected, userId, session?.user?.email ?? null)) {
        this.toastService.show(
          'No pudimos validar que la inscripción te pertenezca. Volvé a iniciar sesión.',
          'error'
        );
        return;
      }

      const cleanFileName = file.name
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(-100);
      storagePath = `${userId}/${Date.now()}_${cleanFileName}`;

      const { error: uploadError } = await this.supabase.storage
        .from('comprobantes')
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || undefined
        });

      if (uploadError) {
        console.error('Error uploading payment proof:', uploadError);
        storagePath = null;
        this.toastService.show('No pudimos subir el comprobante. Intentá nuevamente.', 'error');
        return;
      }

      // El bucket `comprobantes` es privado: se guarda la ruta interna y la URL
      // firmada se genera sólo cuando un usuario autorizado necesita verlo.
      const { error: insertError } = await this.supabase
        .from('academy_payment_proofs')
        .insert({
          enrollment_id: selected.id,
          user_id: userId,
          amount,
          file_url: storagePath,
          notes: this.proofNotes().trim().slice(0, 500) || null,
          status: 'pending'
        });

      if (insertError) {
        console.error('Error registering payment proof:', insertError);
        const cleanupFailed = await this.removeUploadedProof(storagePath);
        storagePath = cleanupFailed ? storagePath : null;
        this.toastService.show(
          cleanupFailed
            ? 'No pudimos registrar el comprobante y quedó un archivo pendiente de limpieza. Contactá a soporte.'
            : 'No pudimos registrar el comprobante. El archivo se descartó; intentá nuevamente.',
          'error'
        );
        return;
      }

      storagePath = null;
      this.toastService.show(
        'Comprobante recibido correctamente. Lo verificaremos a la brevedad.',
        'success'
      );
      this.resetPayModal();
    } catch (error) {
      console.error('Unexpected error submitting proof:', error);
      if (storagePath) {
        await this.removeUploadedProof(storagePath);
      }
      const message = error instanceof Error
        ? error.message
        : 'Error inesperado al enviar el comprobante.';
      this.toastService.show(message, 'error');
    } finally {
      this.isSubmittingProof.set(false);
    }
  }

  /** Compensación: evita comprobantes huérfanos si falla el registro en la base. */
  private async removeUploadedProof(storagePath: string): Promise<boolean> {
    try {
      const { error } = await this.supabase.storage
        .from('comprobantes')
        .remove([storagePath]);

      if (error) {
        console.error('Orphan payment proof could not be removed:', storagePath, error);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Orphan payment proof cleanup failed:', storagePath, error);
      return true;
    }
  }

  private enrollmentBelongsToUser(
    enrollment: StudentEnrollment,
    userId: string,
    sessionEmail: string | null
  ): boolean {
    if (enrollment.user_id) {
      return enrollment.user_id === userId;
    }
    const enrollmentEmail = (enrollment.email || '').trim().toLowerCase();
    const email = (sessionEmail || '').trim().toLowerCase();
    return !!email && enrollmentEmail === email;
  }

  onImgError(event: Event): void {
    const image = event.target as HTMLImageElement | null;
    if (!image) {
      return;
    }

    const fallback = typeof document === 'undefined'
      ? ''
      : new URL('assets/img/branding/inicio.jpg', document.baseURI).href;

    if (image.dataset['fallbackApplied'] === 'true' || (fallback && image.src === fallback)) {
      image.dataset['fallbackApplied'] = 'true';
      return;
    }

    image.dataset['fallbackApplied'] = 'true';
    if (fallback) {
      image.src = fallback;
    }
  }

  /**
   * Fechas `YYYY-MM-DD` son fechas calendario: se construyen en horario local
   * para evitar el corrimiento de un día al interpretarlas como UTC.
   */
  formatDate(value?: string | Date | null): string {
    if (!value) {
      return '';
    }

    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? '' : value.toLocaleDateString('es-AR');
    }

    const calendarDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    const date = calendarDate
      ? new Date(Number(calendarDate[1]), Number(calendarDate[2]) - 1, Number(calendarDate[3]))
      : new Date(value);

    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-AR');
  }

  private toPositiveInteger(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  private toNonNegativeInteger(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  private timestamp(value?: string | null): number {
    if (!value) {
      return 0;
    }
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  }
}
