import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { StudentCampusPage } from './student-campus-page';
import { CoursesService } from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { ToastService } from '@app/shared/services/toast.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { Course, CourseModule } from '@app/features/courses/domain/entities/course.entity';

describe('StudentCampusPage', () => {
  let component: StudentCampusPage;
  let fixture: ComponentFixture<StudentCampusPage>;

  const courseId = 'course-1';
  const moduleId = 'module-1';

  const buildCourse = (overrides: Partial<Course> = {}): Course => ({
    id: courseId,
    title: 'Curso de prueba',
    slug: 'curso-prueba',
    description: 'Aprende reparación de celulares desde cero.',
    duration: '8 semanas',
    schedule: 'A tu ritmo',
    level: 'basic',
    price: 15000,
    image_url: '/assets/img/cursos/1.jpg',
    instructor_name: 'Gabriel Martínez',
    instructor_role: 'Técnico en microelectrónica',
    audience_list: ['Técnicos que quieran iniciarse', 'Emprendedores del rubro'],
    ...overrides
  });

  const buildModules = (overrides: Partial<CourseModule>[] = []): CourseModule[] => [
    {
      id: moduleId,
      course_id: courseId,
      title: 'Módulo 1: Fundamentos',
      description: 'Conceptos iniciales.',
      order_index: 1,
      unlock_date: null,
      ...overrides[0]
    },
    {
      id: 'module-2',
      course_id: courseId,
      title: 'Módulo 2: Avanzado',
      description: '',
      order_index: 2,
      unlock_date: null,
      ...overrides[1]
    }
  ];

  const lessons = [
    {
      id: 'lesson-1',
      module_id: moduleId,
      type: 'video' as const,
      title: 'Video 1',
      url: 'https://video.test/1',
      order_index: 1
    },
    {
      id: 'lesson-2',
      module_id: moduleId,
      type: 'document' as const,
      title: 'PDF 1',
      url: 'https://docs.test/1',
      order_index: 2
    }
  ];

  const mockCoursesService = {
    getCourseBySlug: jest.fn(),
    getModulesByCourseId: jest.fn(),
    getModuleContents: jest.fn(),
    getCourseProgress: jest.fn(),
    markContentCompleted: jest.fn(),
    getExamQuestions: jest.fn(),
    submitExam: jest.fn()
  };

  const mockAuthService = {
    waitForAuth: jest.fn(),
    getCurrentProfile: jest.fn()
  };

  const mockToastService = { show: jest.fn() };

  const enrollmentQuery = {
    select: jest.fn(),
    eq: jest.fn(),
    in: jest.fn(),
    or: jest.fn(),
    ilike: jest.fn(),
    limit: jest.fn(),
    maybeSingle: jest.fn()
  };

  const mockSupabase = { from: jest.fn() };

  const session = { user: { id: 'user-1', email: 'alumno@arecofix.com' } };
  const studentProfile = { id: 'user-1', email: 'alumno@arecofix.com', role: 'customer' as const };

  const confirmedEnrollment = {
    data: { id: 'enrollment-1', status: 'confirmed', payment_plan_status: null, next_due_date: null },
    error: null
  };

  const flush = async (): Promise<void> => {
    for (let tick = 0; tick < 4; tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const setup = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [StudentCampusPage],
      providers: [
        provideRouter([]),
        { provide: CoursesService, useValue: mockCoursesService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ToastService, useValue: mockToastService },
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'curso-prueba' } } }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StudentCampusPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await flush();
  };

  beforeEach(() => {
    jest.clearAllMocks();

    Object.values(enrollmentQuery).forEach((fn) => fn.mockClear());
    enrollmentQuery.select.mockReturnValue(enrollmentQuery);
    enrollmentQuery.eq.mockReturnValue(enrollmentQuery);
    enrollmentQuery.in.mockReturnValue(enrollmentQuery);
    enrollmentQuery.or.mockReturnValue(enrollmentQuery);
    enrollmentQuery.ilike.mockReturnValue(enrollmentQuery);
    enrollmentQuery.limit.mockReturnValue(enrollmentQuery);
    enrollmentQuery.maybeSingle.mockResolvedValue(confirmedEnrollment);
    mockSupabase.from.mockReturnValue(enrollmentQuery);

    mockAuthService.waitForAuth.mockResolvedValue({
      session,
      user: session.user,
      profile: studentProfile,
      isInitialized: true
    });
    mockAuthService.getCurrentProfile.mockReturnValue(studentProfile);

    mockCoursesService.getCourseBySlug.mockReturnValue(of({ data: buildCourse(), error: null }));
    mockCoursesService.getModulesByCourseId.mockReturnValue(of({ data: buildModules(), error: null }));
    mockCoursesService.getModuleContents.mockImplementation((id: string) =>
      of({ data: id === moduleId ? lessons : [], error: null })
    );
    mockCoursesService.getCourseProgress.mockReturnValue(
      of({ data: { progress: 0, completed_contents: [], certificate_id: undefined }, error: null })
    );
    mockCoursesService.markContentCompleted.mockReturnValue(
      of({ data: { progress: 50, completed: 1, total: 2 }, error: null })
    );
  });

  it('crea el componente', async () => {
    await setup();
    expect(component).toBeTruthy();
  });

  describe('carga y estados', () => {
    it('llega a estado ready con inscripción confirmada y muestra el temario', async () => {
      await setup();

      expect(component.state()).toBe('ready');
      expect(component.hasAccess()).toBe(true);
      expect(component.modules().length).toBe(2);

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Curso de prueba');
      expect(text).toContain('Módulo 1: Fundamentos');
      expect(text).toContain('Video 1');
      expect(text).toContain('0% Completado');
    });

    it('muestra Acceso Restringido si no hay inscripción', async () => {
      enrollmentQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
      await setup();

      expect(component.state()).toBe('no-access');
      expect(component.hasAccess()).toBe(false);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Acceso Restringido');
    });

    it('marca not-found cuando el curso no existe', async () => {
      mockCoursesService.getCourseBySlug.mockReturnValue(of({ data: null, error: null }));
      await setup();

      expect(component.state()).toBe('not-found');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Curso no encontrado');
    });

    it('pasa a estado error y permite reintentar', async () => {
      mockCoursesService.getCourseBySlug.mockReturnValue(of({ data: null, error: new Error('boom') }));
      await setup();

      expect(component.state()).toBe('error');
      expect(component.loadError()).toBe('boom');

      mockCoursesService.getCourseBySlug.mockReturnValue(of({ data: buildCourse(), error: null }));
      await component.loadCourseData('curso-prueba');
      fixture.detectChanges();

      expect(component.state()).toBe('ready');
    });
  });

  describe('métricas honestas', () => {
    it('cuenta módulos y clases reales', async () => {
      await setup();

      expect(component.totalModules()).toBe(2);
      expect(component.totalLessons()).toBe(2);
      expect(component.lessonsMetricLabel()).toBe('2 clases');
    });

    it('rotula "clases disponibles" cuando hay módulos bloqueados', async () => {
      mockCoursesService.getModulesByCourseId.mockReturnValue(
        of({
          data: buildModules([{ unlock_date: '2035-01-01T00:00:00Z' }]),
          error: null
        })
      );
      mockCoursesService.getModuleContents.mockImplementation((id: string) =>
        of({ data: id === 'module-2' ? lessons : [], error: null })
      );
      await setup();

      expect(component.hasLockedModules()).toBe(true);
      expect(component.lessonsMetricLabel()).toBe('2 clases disponibles');
    });
  });

  describe('permisos de edición', () => {
    it('no muestra el aviso de edición al alumno', async () => {
      await setup();

      expect(component.canEditCourse()).toBe(false);
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Vista de estudiante');
    });

    it('muestra el aviso compacto al autor del curso', async () => {
      mockCoursesService.getCourseBySlug.mockReturnValue(
        of({ data: buildCourse({ author_id: 'user-1' }), error: null })
      );
      await setup();

      expect(component.isAuthor()).toBe(true);
      expect(component.canEditCourse()).toBe(true);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Vista de estudiante');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Editar curso');
    });
  });

  describe('progreso y certificado', () => {
    it('unifica la finalización en un solo bloque con el certificado', async () => {
      mockCoursesService.getCourseProgress.mockReturnValue(
        of({
          data: {
            progress: 100,
            completed_contents: ['lesson-1', 'lesson-2'],
            certificate_id: 'cert-1'
          },
          error: null
        })
      );
      await setup();

      expect(component.progressPercent()).toBe(100);
      expect(component.certificatePdfUrl()).toBe('/api/academy/certificates/cert-1/pdf');

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('¡Curso Finalizado!');
      expect(text).toContain('¡Felicitaciones! Has completado el 100% del curso');
      expect(text).toContain('Ver Certificado');
      expect(text).toContain('Validar (QR)');
    });

    it('actualiza el progreso al marcar un recurso como completado', async () => {
      await setup();

      component.markContentAsCompleted('lesson-1', new Event('click'));
      fixture.detectChanges();

      expect(component.isCompleted('lesson-1')).toBe(true);
      expect(component.progressPercent()).toBe(50);
      expect(mockCoursesService.markContentCompleted).toHaveBeenCalledWith('lesson-1');
    });

    it('no permite marcar progreso con la membresía suspendida', async () => {
      enrollmentQuery.maybeSingle.mockResolvedValue({
        data: {
          id: 'enrollment-1',
          status: 'confirmed',
          payment_plan_status: 'suspended',
          next_due_date: null
        },
        error: null
      });
      await setup();

      expect(component.isBlocked()).toBe(true);
      component.markContentAsCompleted('lesson-1', new Event('click'));

      expect(mockCoursesService.markContentCompleted).not.toHaveBeenCalled();
      expect(mockToastService.show).toHaveBeenCalled();
    });

    it('calcula el progreso sobre los recursos cargados cuando no hay certificado', async () => {
      mockCoursesService.getCourseProgress.mockReturnValue(
        of({ data: { progress: 0, completed_contents: ['lesson-1'], certificate_id: undefined }, error: null })
      );
      await setup();

      expect(component.completedLessons()).toBe(1);
      expect(component.totalLessons()).toBe(2);
      expect(component.progressPercent()).toBe(50);
    });
  });

  describe('navegación entre módulos', () => {
    it('expande el primer módulo por defecto', async () => {
      await setup();

      expect(component.moduleViews()[0].expanded).toBe(true);
      expect(component.moduleViews()[1].expanded).toBe(false);
    });

    it('permite saltar a otro módulo desde el índice', async () => {
      await setup();

      component.scrollToModule('module-2');

      expect(component.moduleViews()[1].expanded).toBe(true);
      expect(component.moduleViews()[0].expanded).toBe(false);
    });

    it('mantiene los módulos bloqueados sin materiales', async () => {
      mockCoursesService.getModulesByCourseId.mockReturnValue(
        of({
          data: buildModules([{ unlock_date: '2035-01-01T00:00:00Z' }]),
          error: null
        })
      );
      await setup();
      mockCoursesService.getModuleContents.mockClear();

      const [first] = component.moduleViews();
      expect(first.locked).toBe(true);
      expect(first.contents.length).toBe(0);
      expect(first.unlockNote).toContain('Disponible el');
      expect(mockCoursesService.getModuleContents).not.toHaveBeenCalledWith(moduleId);
    });
  });
});
