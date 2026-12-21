import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AdminCoursesPage } from './admin-courses-page';
import {
  CourseChangeEvent,
  CoursesService,
} from '@app/core/services/courses.service';
import { CertificatesService } from '@app/features/courses/application/services/certificates.service';
import { ToastService } from '@app/shared/services/toast.service';
import { LoggerService } from '@app/core/services/logger.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { Course, CourseLevel } from '@app/features/courses/domain/entities/course.entity';

function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Curso de prueba',
    slug: 'curso-de-prueba',
    description: 'Descripción',
    duration: '2 meses',
    schedule: 'Lunes 18 h',
    level: CourseLevel.BASIC,
    price: 1000,
    image_url: 'assets/img/cursos/1.jpg',
    is_active: true,
    ...overrides,
  };
}

describe('AdminCoursesPage', () => {
  let courseChanges$: Subject<CourseChangeEvent>;
  let mockCoursesService: {
    getCourses: jest.Mock;
    updateCourse: jest.Mock;
    deleteCourse: jest.Mock;
    watchCourseChanges: jest.Mock;
  };
  let mockCertificatesService: {
    getAllCertificatesAdmin: jest.Mock;
    revokeCertificateById: jest.Mock;
    reactivateCertificateById: jest.Mock;
  };
  let mockToastService: { show: jest.Mock };

  const activeCourse = makeCourse({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Activo' });
  const draftCourse = makeCourse({
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    title: 'Borrador',
    slug: 'borrador',
    is_active: false,
  });

  const mockSupabase = {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          not: jest.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
    }),
  };

  beforeEach(async () => {
    courseChanges$ = new Subject<CourseChangeEvent>();
    mockCoursesService = {
      getCourses: jest.fn().mockReturnValue(ofResponse([activeCourse, draftCourse])),
      updateCourse: jest.fn().mockImplementation((id: string) =>
        ofResponse({ ...activeCourse, id, is_active: true }),
      ),
      deleteCourse: jest.fn().mockReturnValue(of({ error: null })),
      watchCourseChanges: jest.fn().mockReturnValue(courseChanges$.asObservable()),
    };
    mockCertificatesService = {
      getAllCertificatesAdmin: jest.fn().mockResolvedValue([]),
      revokeCertificateById: jest.fn(),
      reactivateCertificateById: jest.fn(),
    };
    mockToastService = { show: jest.fn() };

    jest.spyOn(window, 'confirm').mockReturnValue(true);

    await TestBed.configureTestingModule({
      imports: [AdminCoursesPage],
      providers: [
        provideRouter([]),
        { provide: CoursesService, useValue: mockCoursesService },
        { provide: CertificatesService, useValue: mockCertificatesService },
        { provide: ToastService, useValue: mockToastService },
        {
          provide: LoggerService,
          useValue: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
        },
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    courseChanges$.complete();
  });

  function ofResponse(data: Course | null) {
    return of({ data, error: null });
  }

  it('compila el template y carga cursos incluyendo inactivos', () => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component).toBeTruthy();
    expect(mockCoursesService.getCourses).toHaveBeenCalledWith({ includeInactive: true });
    expect(component.courses()).toHaveLength(2);
  });

  it('separa activos de pendientes usando is_active', () => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.activeCoursesCount()).toBe(1);
    expect(component.pendingCoursesCount()).toBe(1);

    component.activeTab.set('pendientes');
    fixture.detectChanges();
    expect(component.filteredCourses().map((c) => c.id)).toEqual([draftCourse.id]);

    component.activeTab.set('activos');
    fixture.detectChanges();
    expect(component.filteredCourses().map((c) => c.id)).toEqual([activeCourse.id]);
  });

  it('aprobar publica el curso via updateCourse y actualiza la lista local', async () => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    await component.approveCourse(draftCourse);

    expect(mockCoursesService.updateCourse).toHaveBeenCalledWith(draftCourse.id, {
      is_active: true,
    });
    expect(component.courses().find((c) => c.id === draftCourse.id)?.is_active).toBe(true);
    expect(mockToastService.show).toHaveBeenCalledWith(
      expect.stringContaining('publicado'),
      'success',
    );
  });

  it('no elimina un curso si deleteCourse devuelve error', () => {
    mockCoursesService.deleteCourse.mockReturnValue(
      of({ error: { message: 'denied' } }),
    );
    const fixture = TestBed.createComponent(AdminCoursesPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.deleteCourse(activeCourse);

    expect(component.courses()).toHaveLength(2);
    expect(mockToastService.show).toHaveBeenCalledWith(
      expect.stringContaining('denied'),
      'error',
    );
  });

  it('elimina el curso de la lista cuando deleteCourse no devuelve error', () => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.deleteCourse(draftCourse);

    expect(component.courses().map((c) => c.id)).toEqual([activeCourse.id]);
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('rechazar'),
    );
  });

  it('recarga silenciosamente ante cambios realtime con debounce', fakeAsync(() => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    fixture.detectChanges();
    expect(mockCoursesService.getCourses).toHaveBeenCalledTimes(1);

    courseChanges$.next({
      type: 'UPDATE',
      courseId: activeCourse.id,
      source: 'realtime',
    });
    courseChanges$.next({
      type: 'UPDATE',
      courseId: activeCourse.id,
      source: 'realtime',
    });
    tick(300);

    expect(mockCoursesService.getCourses).toHaveBeenCalledTimes(2);
  }));
});
