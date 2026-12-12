import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { StudentMyCoursesPage } from './student-my-courses-page';
import { CoursesService } from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { CourseRepository } from '@app/features/courses/domain/repositories/course.repository';
import { SeoService } from '@app/core/services/seo.service';
import { CertificatesService } from '@app/features/courses/application/services/certificates.service';
import { ToastService } from '@app/shared/services/toast.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { StudentEnrollment } from '@app/features/courses/domain/entities/course.entity';

describe('StudentMyCoursesPage', () => {
  let component: StudentMyCoursesPage;
  let fixture: ComponentFixture<StudentMyCoursesPage>;

  const mockCoursesService = {
    getUserEnrolledCourses: jest.fn()
  };
  const mockAuthService = {
    getSession: jest.fn(),
    getUser: jest.fn(),
    getCurrentProfile: jest.fn(),
    getUserProfile: jest.fn(),
    waitForAuth: jest.fn()
  };
  const mockCourseRepo = {
    getAll: jest.fn()
  };
  const mockSeoService = {
    setPageData: jest.fn()
  };
  const mockCertificatesService = {
    getStudentCertificates: jest.fn()
  };
  const mockToastService = {
    show: jest.fn()
  };

  const mockUpload = jest.fn();
  const mockGetPublicUrl = jest.fn();
  const mockRemove = jest.fn();
  const mockInsert = jest.fn();

  const mockSupabase = {
    from: jest.fn(),
    storage: {
      from: jest.fn()
    }
  };

  const session = {
    user: { id: 'user-1', email: 'alumno@arecofix.com' }
  };

  const profile = {
    id: 'user-1',
    email: 'alumno@arecofix.com',
    role: 'student' as const
  };

  const enrollment = (overrides: Partial<StudentEnrollment> = {}): StudentEnrollment => ({
    id: 'enrollment-1',
    course_id: 'course-1',
    user_id: 'user-1',
    full_name: 'Alumno de prueba',
    email: 'alumno@arecofix.com',
    status: 'confirmed',
    ...overrides
  });

  const course = {
    id: 'course-1',
    title: 'Curso de prueba',
    slug: 'curso-prueba'
  };

  const pdfFile = (name = 'comprobante.pdf', type = 'application/pdf'): File =>
    new File(['contenido'], name, { type });

  const setPaymentData = (file: File | null, amount = 20000): void => {
    component.openPayModal(enrollment());
    component.selectedProofFile.set(file);
    component.proofAmount.set(amount);
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({ data: [], error: null }));
    mockAuthService.getSession.mockResolvedValue(session);
    mockAuthService.getUser.mockResolvedValue(session.user);
    mockAuthService.getCurrentProfile.mockReturnValue(profile);
    mockAuthService.getUserProfile.mockResolvedValue(profile);
    mockAuthService.waitForAuth.mockResolvedValue({
      session,
      user: session.user,
      profile,
      isInitialized: true
    });
    mockCourseRepo.getAll.mockResolvedValue([]);
    mockCertificatesService.getStudentCertificates.mockResolvedValue([]);
    mockUpload.mockResolvedValue({ data: { path: 'user-1/proof.pdf' }, error: null });
    mockGetPublicUrl.mockReturnValue({
      data: { publicUrl: 'https://cdn.example.test/proof.pdf' }
    });
    mockRemove.mockResolvedValue({ data: [], error: null });
    mockInsert.mockResolvedValue({ error: null });

    mockSupabase.storage.from.mockReturnValue({
      upload: mockUpload,
      getPublicUrl: mockGetPublicUrl,
      remove: mockRemove
    });
    mockSupabase.from.mockReturnValue({
      insert: mockInsert
    });

    await TestBed.configureTestingModule({
      imports: [StudentMyCoursesPage],
      providers: [
        provideRouter([]),
        { provide: CoursesService, useValue: mockCoursesService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: CourseRepository, useValue: mockCourseRepo },
        { provide: SeoService, useValue: mockSeoService },
        { provide: CertificatesService, useValue: mockCertificatesService },
        { provide: ToastService, useValue: mockToastService },
        { provide: SUPABASE_CLIENT, useValue: mockSupabase }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StudentMyCoursesPage);
    component = fixture.componentInstance;
  });

  it('crea el componente', () => {
    expect(component).toBeTruthy();
  });

  describe('Inicialización y permisos', () => {
    it('resuelve la identidad esperando el perfil y habilita el portal docente', async () => {
      const instructorProfile = { ...profile, role: 'instructor' as const };
      mockAuthService.waitForAuth.mockResolvedValue({
        session,
        user: session.user,
        profile: instructorProfile,
        isInitialized: true
      });
      mockCourseRepo.getAll.mockResolvedValue([
        { ...course, author_id: 'user-1' } as never,
        { id: 'course-2', title: 'Ajeno', slug: 'ajeno', author_id: 'user-2' } as never
      ]);

      await component.ngOnInit();

      expect(component.isInstructor()).toBe(true);
      expect(component.instructorState()).toBe('ready');
      expect(component.authoredCourses()).toHaveLength(1);
      expect(component.authoredCourses()[0].id).toBe('course-1');
    });

    it('carga el perfil por id si el estado de auth todavía no lo tiene', async () => {
      mockAuthService.waitForAuth.mockResolvedValue({
        session,
        user: session.user,
        profile: null,
        isInitialized: true
      });
      mockAuthService.getCurrentProfile.mockReturnValue(null);
      mockAuthService.getUserProfile.mockResolvedValue({ ...profile, role: 'admin' });
      mockCourseRepo.getAll.mockResolvedValue([]);

      await component.ngOnInit();

      expect(mockAuthService.getUserProfile).toHaveBeenCalledWith('user-1');
      expect(component.isAdmin()).toBe(true);
      expect(component.instructorState()).toBe('ready');
    });

    it('un administrador ve todo el catálogo del portal docente', async () => {
      mockAuthService.waitForAuth.mockResolvedValue({
        session,
        user: session.user,
        profile: { ...profile, role: 'admin' },
        isInitialized: true
      });
      mockCourseRepo.getAll.mockResolvedValue([
        { ...course, author_id: 'user-1' } as never,
        { id: 'course-2', title: 'De otro autor', slug: 'otro', author_id: 'user-9' } as never
      ]);

      await component.ngOnInit();

      expect(component.authoredCourses()).toHaveLength(2);
    });

    it('sin sesión informa el error y no consulta cursos', async () => {
      mockAuthService.waitForAuth.mockResolvedValue({
        session: null,
        user: null,
        profile: null,
        isInitialized: true
      });
      mockAuthService.getSession.mockResolvedValue(null);
      mockAuthService.getUser.mockResolvedValue(null);

      await component.ngOnInit();

      expect(component.identityMissing()).toBe(true);
      expect(component.studentState()).toBe('error');
      expect(mockCoursesService.getUserEnrolledCourses).not.toHaveBeenCalled();
    });

    it('un alumno no accede al portal docente', async () => {
      await component.ngOnInit();

      expect(component.canAccessInstructorPortal()).toBe(false);
      expect(component.instructorState()).toBe('idle');
      expect(mockCourseRepo.getAll).not.toHaveBeenCalled();
    });

    it('normaliza la pestaña activa si el usuario pierde permisos', async () => {
      component.activeTab.set('instructor');
      await component.ngOnInit();

      expect(component.activeTab()).toBe('estudios');
    });

    it('permite navegar las pestañas con teclado', () => {
      component.isInstructor.set(true);
      const event = { key: 'ArrowRight', preventDefault: jest.fn() } as unknown as KeyboardEvent;

      component.onTabKeydown(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(component.activeTab()).toBe('instructor');
    });
  });

  describe('Estados académicos y badges', () => {
    it.each([
      ['active', '#4CAA47'],
      ['grace_period', '#AB5448'],
      ['suspended', '#AB4948'],
      ['pending_payment', '#486EAB'],
      ['completed', '#48AB87'],
      ['scholarship', '#5648AB']
    ] as const)('usa el color de marca para el estado %s', (status, color) => {
      expect(component.getBadgeClass(status)).toContain(color);
    });

    it('identifica los estados desconocidos sin confundirlos con uno habilitado', () => {
      expect(component.getBadgeClass('desconocido' as never)).toContain('#1A1A40');
      expect(component.getBadgeLabel(enrollment({
        effective_status: 'desconocido' as never
      }))).toBe('Estado por verificar');
    });

    it('devuelve una etiqueta de estado activo con vencimiento', () => {
      const item = enrollment({
        effective_status: 'active',
        next_due_date: '2026-12-01T00:00:00Z'
      });
      expect(component.getBadgeLabel(item)).toContain('Al día');
      expect(component.getBadgeLabel(item)).toContain('Vto.');
    });

    it('usa la regla del calculador para la fecha límite de gracia', () => {
      const withDate = enrollment({
        effective_status: 'grace_period',
        next_due_date: '2026-12-01T00:00:00Z'
      });
      const withoutDate = enrollment({ effective_status: 'grace_period' });

      expect(component.getBadgeLabel(withDate)).toContain('En gracia hasta');
      expect(component.getBadgeLabel(withoutDate)).toBe('En período de gracia');
    });

    it.each([
      ['suspended', 'Acceso suspendido'],
      ['pending_payment', 'Pendiente de pago'],
      ['completed', 'Curso completado'],
      ['scholarship', 'Becado'],
      ['cancelled', 'Inscripción cancelada'],
      ['rejected', 'Inscripción rechazada']
    ] as const)('describe el estado %s', (status, label) => {
      expect(component.getBadgeLabel(enrollment({ effective_status: status }))).toBe(label);
    });

    it('no calcula progreso cuando no hay plan de cuotas', () => {
      expect(component.getInstallmentProgress(enrollment({ installments_count: 0 }))).toBeNull();
      expect(component.getInstallmentProgress(enrollment({ installments_count: null as never }))).toBeNull();
      expect(component.getInstallmentProgress(enrollment({}))).toBeNull();
    });

    it('limita el progreso de cuotas entre 0 y 100', () => {
      expect(component.getInstallmentProgress(enrollment({
        installments_paid: 2,
        installments_count: 4
      }))).toBe(50);

      expect(component.getInstallmentProgress(enrollment({
        installments_paid: 8,
        installments_count: 4
      }))).toBe(100);

      expect(component.getInstallmentProgress(enrollment({
        installments_paid: -2,
        installments_count: 4
      }))).toBe(0);
    });

    it('interpreta las fechas calendario sin corrimiento de zona horaria', () => {
      expect(component.formatDate('2026-12-01')).toBe('1/12/2026');
      expect(component.formatDate('2026-12-31')).toBe('31/12/2026');
      expect(component.formatDate(null)).toBe('');
      expect(component.formatDate('no-es-fecha')).toBe('');
    });
  });

  describe('Carga de cursos', () => {
    it('deja de cargar y expone el error cuando la consulta falla', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(
        throwError(() => new Error('network error'))
      );

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.loading()).toBe(false);
      expect(component.studentState()).toBe('error');
      expect(component.loadError()).toContain('No pudimos recuperar tus cursos');
      expect(component.courseCards()).toHaveLength(0);
    });

    it('carga inscripciones, calcula el estado y espera los certificados', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
        data: [enrollment({ course, next_due_date: '2020-01-01' })],
        error: null
      }));
      mockCertificatesService.getStudentCertificates.mockResolvedValue([
        {
          id: 'cert-1',
          course_id: 'course-1',
          tenant_id: 't1',
          email: 'alumno@arecofix.com',
          student_dni: '123',
          student_name: 'Alumno',
          pdf_url: 'https://cdn.example.test/cert-1.pdf',
          issued_at: '2026-01-01T00:00:00Z',
          status: 'valid'
        }
      ]);

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.studentState()).toBe('ready');
      expect(component.courseCards()).toHaveLength(1);
      expect(component.courseCards()[0].status).toBe('suspended');
      expect(component.courseCards()[0].canEnterClassroom).toBe(false);
      expect(component.courseCards()[0].certificate?.downloadUrl)
        .toBe('https://cdn.example.test/cert-1.pdf');
    });

    it('informa inscripciones incompletas en lugar de ocultarlas', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
        data: [enrollment({ course }), enrollment({ id: 'enrollment-2', course: undefined })],
        error: null
      }));

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.courseCards()).toHaveLength(1);
      expect(component.incompleteEnrollments()).toBe(1);
    });

    it('marca los certificados como no disponibles si falla su consulta', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
        data: [enrollment({ course })],
        error: null
      }));
      mockCertificatesService.getStudentCertificates.mockRejectedValue(new Error('boom'));

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.studentState()).toBe('ready');
      expect(component.certificatesUnavailable()).toBe(true);
      expect(component.courseCards()).toHaveLength(1);
    });

    it('ignora certificados revocados y elige el más reciente por curso', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
        data: [enrollment({ course })],
        error: null
      }));
      mockCertificatesService.getStudentCertificates.mockResolvedValue([
        {
          id: 'cert-viejo', course_id: 'course-1', tenant_id: 't1', email: 'a@b.c',
          student_dni: '1', student_name: 'A', pdf_url: 'https://cdn/x-viejo.pdf',
          issued_at: '2025-01-01T00:00:00Z', status: 'valid'
        },
        {
          id: 'cert-nuevo', course_id: 'course-1', tenant_id: 't1', email: 'a@b.c',
          student_dni: '1', student_name: 'A', pdf_url: 'https://cdn/x-nuevo.pdf',
          issued_at: '2026-01-01T00:00:00Z', status: 'valid'
        }
      ]);

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.courseCards()[0].certificate?.downloadUrl).toBe('https://cdn/x-nuevo.pdf');
    });

    it('no expone certificados revocados ni sin identificador', async () => {
      mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
        data: [enrollment({ course })],
        error: null
      }));
      mockCertificatesService.getStudentCertificates.mockResolvedValue([
        {
          id: 'cert-revocado', course_id: 'course-1', tenant_id: 't1', email: 'a@b.c',
          student_dni: '1', student_name: 'A', pdf_url: 'https://cdn/rev.pdf',
          issued_at: '2026-01-01T00:00:00Z', status: 'revoked'
        }
      ]);

      await component.loadMyCourses('alumno@arecofix.com', 'user-1');

      expect(component.courseCards()[0].certificate).toBeNull();
    });
  });

  describe('Acceso al aula', () => {
    const daysFromNow = (days: number): string =>
      new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    const accessCases: ReadonlyArray<{
      name: string;
      overrides: Partial<StudentEnrollment>;
      expectedStatus: string;
      canEnterClassroom: boolean;
    }> = [
      {
        name: 'active',
        overrides: { payment_plan_status: 'active', next_due_date: daysFromNow(5) },
        expectedStatus: 'active',
        canEnterClassroom: true
      },
      {
        name: 'grace_period',
        overrides: { payment_plan_status: 'active', next_due_date: daysFromNow(-3) },
        expectedStatus: 'grace_period',
        canEnterClassroom: true
      },
      {
        name: 'suspended',
        overrides: { payment_plan_status: 'suspended' },
        expectedStatus: 'suspended',
        canEnterClassroom: false
      },
      {
        name: 'pending_payment',
        overrides: { payment_plan_status: 'pending_payment' },
        expectedStatus: 'pending_payment',
        canEnterClassroom: false
      },
      {
        name: 'completed',
        overrides: { status: 'completed' },
        expectedStatus: 'completed',
        canEnterClassroom: true
      },
      {
        name: 'scholarship',
        overrides: { payment_plan_status: 'scholarship' },
        expectedStatus: 'scholarship',
        canEnterClassroom: true
      },
      {
        name: 'cancelled',
        overrides: { status: 'cancelled' },
        expectedStatus: 'cancelled',
        canEnterClassroom: false
      },
      {
        name: 'rejected',
        overrides: { status: 'rejected' },
        expectedStatus: 'rejected',
        canEnterClassroom: false
      },
      {
        name: 'pending',
        overrides: { payment_plan_status: 'pending' },
        expectedStatus: 'pending_payment',
        canEnterClassroom: false
      }
    ];

    it.each(accessCases)(
      'define acceso explícito para el estado $name',
      async ({ overrides, expectedStatus, canEnterClassroom }) => {
        mockCoursesService.getUserEnrolledCourses.mockReturnValue(of({
          data: [enrollment({ course, ...overrides })],
          error: null
        }));

        await component.loadMyCourses('alumno@arecofix.com', 'user-1');

        expect(component.courseCards()[0].status).toBe(expectedStatus);
        expect(component.courseCards()[0].canEnterClassroom).toBe(canEnterClassroom);
      }
    );
  });

  describe('Modal de pago', () => {
    it('abre el modal y calcula el importe sugerido', () => {
      const item = enrollment({
        agreed_price: 120000,
        installments_count: 6,
        installment_amount: 20000
      });

      component.openPayModal(item);

      expect(component.showPayModal()).toBe(true);
      expect(component.selectedEnrollmentForPay()).toEqual(
        expect.objectContaining({ ...item, effective_status: 'active' })
      );
      expect(component.proofAmount()).toBe(20000);
    });

    it('rechaza abrir el pago de una inscripción no habilitada', () => {
      component.openPayModal(enrollment({
        effective_status: 'completed',
        agreed_price: 120000,
        installments_count: 6
      }));

      expect(component.showPayModal()).toBe(false);
      expect(mockToastService.show).toHaveBeenCalledWith(
        'Esta inscripción no admite el registro de un pago en este momento.',
        'error'
      );
    });

    it('calcula el importe cuando no existe installment_amount', () => {
      expect(component.getInstallmentAmount(enrollment({
        agreed_price: 90000,
        installments_count: 3
      }))).toBe(30000);
    });

    it('no sugiere importe si no hay precio ni plan', () => {
      expect(component.getInstallmentAmount(enrollment({}))).toBe(0);
    });

    it('muestra la cuota siguiente sólo si queda plan por pagar', () => {
      component.openPayModal(enrollment({ installments_paid: 2, installments_count: 6 }));
      expect(component.selectedInstallment()?.nextNumber).toBe(3);

      component.openPayModal(enrollment({ installments_paid: 6, installments_count: 6 }));
      expect(component.selectedInstallment()?.nextNumber).toBeNull();
    });

    it('limpia los datos del modal al cerrarlo', () => {
      component.openPayModal(enrollment());
      component.closePayModal();

      expect(component.showPayModal()).toBe(false);
      expect(component.selectedEnrollmentForPay()).toBeNull();
      expect(component.selectedProofFile()).toBeNull();
    });

    it('no cierra el modal mientras se envía el comprobante', () => {
      component.openPayModal(enrollment());
      component.isSubmittingProof.set(true);

      component.closePayModal();

      expect(component.showPayModal()).toBe(true);
      component.isSubmittingProof.set(false);
    });
  });

  describe('Validación y envío de comprobantes', () => {
    it('rechaza el envío cuando falta el archivo', async () => {
      setPaymentData(null);

      await component.submitProof();

      expect(mockToastService.show).toHaveBeenCalledWith(
        'Seleccioná el archivo de comprobante.',
        'error'
      );
      expect(mockUpload).not.toHaveBeenCalled();
    });

    it('rechaza un tipo de archivo no permitido', () => {
      const input = document.createElement('input');
      input.type = 'file';
      const invalidFile = new File(['contenido'], 'archivo.exe', {
        type: 'application/octet-stream'
      });
      Object.defineProperty(input, 'files', { value: [invalidFile] });

      component.onProofFileSelected({ target: input } as unknown as Event);

      expect(component.selectedProofFile()).toBeNull();
      expect(component.proofFileError()).toContain('PDF, JPG o PNG');
    });

    it('rechaza archivos cuya extensión no coincide con el MIME', () => {
      const input = document.createElement('input');
      input.type = 'file';
      const mismatched = new File(['contenido'], 'comprobante.pdf', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [mismatched] });

      component.onProofFileSelected({ target: input } as unknown as Event);

      expect(component.selectedProofFile()).toBeNull();
      expect(component.proofFileError()).toContain('no coincide');
    });

    it('rechaza un archivo vacío', () => {
      const input = document.createElement('input');
      input.type = 'file';
      const emptyFile = new File([], 'comprobante.pdf', { type: 'application/pdf' });
      Object.defineProperty(input, 'files', { value: [emptyFile] });

      component.onProofFileSelected({ target: input } as unknown as Event);

      expect(component.selectedProofFile()).toBeNull();
      expect(component.proofFileError()).toContain('vacío');
    });

    it('rechaza un importe inválido', async () => {
      setPaymentData(pdfFile(), 0);

      await component.submitProof();

      expect(mockUpload).not.toHaveBeenCalled();
      expect(component.proofAmountError()).toContain('importe válido');
    });

    it('no envía el comprobante sin sesión autenticada', async () => {
      mockAuthService.getSession.mockResolvedValue(null);
      setPaymentData(pdfFile());

      await component.submitProof();

      expect(mockUpload).not.toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockToastService.show).toHaveBeenCalledWith(
        'Tu sesión expiró. Volvé a iniciar sesión para enviar el comprobante.',
        'error'
      );
    });

    it('no acepta el user_id de la inscripción como identidad alternativa', async () => {
      mockAuthService.getSession.mockResolvedValue(null);
      component.openPayModal(enrollment({ user_id: 'otro-usuario' }));
      component.selectedProofFile.set(pdfFile());
      component.proofAmount.set(20000);

      await component.submitProof();

      expect(mockUpload).not.toHaveBeenCalled();
    });

    it('rechaza inscribir un pago de una inscripción ajena', async () => {
      component.openPayModal(enrollment({
        user_id: 'otro-usuario',
        email: 'otro@arecofix.com'
      }));
      component.selectedProofFile.set(pdfFile());
      component.proofAmount.set(20000);

      await component.submitProof();

      expect(mockUpload).not.toHaveBeenCalled();
      expect(mockToastService.show).toHaveBeenCalledWith(
        'No pudimos validar que la inscripción te pertenezca. Volvé a iniciar sesión.',
        'error'
      );
    });

    it('sube el archivo y registra el comprobante con la ruta interna', async () => {
      setPaymentData(pdfFile());
      component.proofNotes.set('Transferencia 1234');

      await component.submitProof();

      expect(mockSupabase.storage.from).toHaveBeenCalledWith('comprobantes');
      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringMatching(/^user-1\/\d+_comprobante\.pdf$/),
        expect.any(File),
        expect.objectContaining({ upsert: false, contentType: 'application/pdf' })
      );
      expect(mockSupabase.from).toHaveBeenCalledWith('academy_payment_proofs');
      expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({
        enrollment_id: 'enrollment-1',
        user_id: 'user-1',
        amount: 20000,
        file_url: expect.stringMatching(/^user-1\/\d+_comprobante\.pdf$/),
        notes: 'Transferencia 1234',
        status: 'pending'
      }));
      expect(mockGetPublicUrl).not.toHaveBeenCalled();
      expect(component.showPayModal()).toBe(false);
      expect(mockToastService.show).toHaveBeenCalledWith(
        'Comprobante recibido correctamente. Lo verificaremos a la brevedad.',
        'success'
      );
    });

    it('no registra el comprobante si falla la subida', async () => {
      mockUpload.mockResolvedValueOnce({
        data: null,
        error: { message: 'storage unavailable' }
      });
      setPaymentData(pdfFile());

      await component.submitProof();

      expect(mockInsert).not.toHaveBeenCalled();
      expect(component.showPayModal()).toBe(true);
    });

    it('limpia el archivo subido si falla el registro en la base', async () => {
      mockInsert.mockResolvedValueOnce({ error: { message: 'insert failed' } });
      setPaymentData(pdfFile());

      await component.submitProof();

      expect(mockRemove).toHaveBeenCalledWith([
        expect.stringMatching(/^user-1\/\d+_comprobante\.pdf$/)
      ]);
      expect(mockToastService.show).toHaveBeenCalledWith(
        'No pudimos registrar el comprobante. El archivo se descartó; intentá nuevamente.',
        'error'
      );
      expect(component.showPayModal()).toBe(true);
    });

    it('informa si la limpieza del archivo huérfano también falla', async () => {
      mockInsert.mockResolvedValueOnce({ error: { message: 'insert failed' } });
      mockRemove.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
      setPaymentData(pdfFile());

      await component.submitProof();

      expect(mockToastService.show).toHaveBeenCalledWith(
        'No pudimos registrar el comprobante y quedó un archivo pendiente de limpieza. Contactá a soporte.',
        'error'
      );
    });

    it('evita envíos duplicados mientras hay uno en curso', async () => {
      component.isSubmittingProof.set(true);
      setPaymentData(pdfFile());

      await component.submitProof();

      expect(mockUpload).not.toHaveBeenCalled();
    });
  });

  describe('Portal de instructor', () => {
    it('expone error y permite reintentar la carga docente', async () => {
      mockAuthService.waitForAuth.mockResolvedValue({
        session,
        user: session.user,
        profile: { ...profile, role: 'instructor' },
        isInitialized: true
      });
      mockCourseRepo.getAll.mockRejectedValueOnce(new Error('rls'));

      await component.ngOnInit();

      expect(component.instructorState()).toBe('error');
      expect(component.instructorError()).toContain('portal docente');

      mockCourseRepo.getAll.mockResolvedValueOnce([{ ...course, author_id: 'user-1' } as never]);
      await component.retryInstructorLoad();

      expect(component.instructorState()).toBe('ready');
      expect(component.authoredCoursesTotal()).toBe(1);
    });

    it('limita la vista a seis cursos e informa el total', async () => {
      mockAuthService.waitForAuth.mockResolvedValue({
        session,
        user: session.user,
        profile: { ...profile, role: 'instructor' },
        isInitialized: true
      });
      mockCourseRepo.getAll.mockResolvedValue(
        Array.from({ length: 8 }, (_, index) => ({
          id: `course-${index}`,
          title: `Curso ${index}`,
          slug: `curso-${index}`,
          author_id: 'user-1'
        })) as never
      );

      await component.ngOnInit();

      expect(component.visibleAuthoredCourses()).toHaveLength(6);
      expect(component.authoredCoursesTotal()).toBe(8);
      expect(component.authoredCoursesTruncated()).toBe(true);
    });
  });
});
