import { PLATFORM_ID, PendingTasks } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { Subject, of } from 'rxjs';
import { CourseDetailComponent } from './course-detail.component';
import { CoursesService } from '@app/core/services/courses.service';
import { AuthService } from '@app/core/services/auth.service';
import { SeoService } from '@app/core/services/seo.service';
import { LoggerService } from '@app/core/services/logger.service';
import { AnalyticsService } from '@app/core/services/analytics.service';
import { Course } from '@app/features/courses/domain/entities/course.entity';

function buildCourse(id: string, title: string): Course {
  return {
    id,
    slug: `slug-${id}`,
    title,
    description: `Descripción de ${title}`,
    level: 'basic',
    price: 1000,
    sale_price: 0,
    image_url: '',
    author_id: 'author-1',
  } as unknown as Course;
}

describe('CourseDetailComponent', () => {
  let paramMap$: Subject<{ get: (key: string) => string | null }>;
  let responseA$: Subject<{ data: Course | null; error: unknown }>;
  let responseB$: Subject<{ data: Course | null; error: unknown }>;
  let getCourseBySlug: jest.Mock;
  let getModulesByCourseId: jest.Mock;
  let registerStudent: jest.Mock;
  let seoService: { setPageData: jest.Mock };
  let analytics: { capture: jest.Mock };

  async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }

  beforeEach(async () => {
    paramMap$ = new Subject();
    responseA$ = new Subject();
    responseB$ = new Subject();
    getCourseBySlug = jest.fn((slug: string) =>
      slug === 'slug-course-a' ? responseA$.asObservable() : responseB$.asObservable(),
    );
    getModulesByCourseId = jest.fn().mockReturnValue(of({ data: [], error: null }));
    registerStudent = jest.fn().mockResolvedValue({ data: {}, error: null });
    seoService = { setPageData: jest.fn() };
    analytics = { capture: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [CourseDetailComponent],
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable() },
        },
        {
          provide: CoursesService,
          useValue: {
            getCourseBySlug,
            getModulesByCourseId,
            getModuleContents: jest.fn().mockReturnValue(of({ data: [], error: null })),
            registerStudent,
            watchCourseChanges: jest.fn().mockReturnValue(of()),
          },
        },
        { provide: AuthService, useValue: { getCurrentProfile: jest.fn().mockReturnValue(null) } },
        { provide: SeoService, useValue: seoService },
        { provide: LoggerService, useValue: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() } },
        { provide: AnalyticsService, useValue: analytics },
        { provide: PendingTasks, useValue: { add: jest.fn(() => jest.fn()) } },
      ],
    })
      .overrideComponent(CourseDetailComponent, { set: { template: '' } })
      .compileComponents();
  });

  it('ignores a stale course response after the route slug changes', async () => {
    const fixture = TestBed.createComponent(CourseDetailComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    paramMap$.next({ get: (key) => (key === 'slug' ? 'slug-course-a' : null) });
    paramMap$.next({ get: (key) => (key === 'slug' ? 'slug-course-b' : null) });

    responseB$.next({ data: buildCourse('course-b', 'Curso B'), error: null });
    responseB$.complete();
    await flushMicrotasks();

    expect(component.vm?.courseId).toBe('course-b');
    expect(component.loading).toBe(false);

    responseA$.next({ data: buildCourse('course-a', 'Curso A'), error: null });
    responseA$.complete();
    await flushMicrotasks();

    expect(component.vm?.courseId).toBe('course-b');
    expect(getModulesByCourseId).toHaveBeenCalledWith('course-b');
    expect(getModulesByCourseId).not.toHaveBeenCalledWith('course-a');
    expect(seoService.setPageData).toHaveBeenCalledTimes(1);
    expect(seoService.setPageData).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('Curso B') }),
    );
  });

  it('emits generate_lead after a successful pre-inscription without PII', async () => {
    const fixture = TestBed.createComponent(CourseDetailComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    paramMap$.next({ get: (key) => (key === 'slug' ? 'slug-course-b' : null) });
    responseB$.next({ data: buildCourse('course-b', 'Curso B'), error: null });
    responseB$.complete();
    await flushMicrotasks();

    component.openRegistration();
    component.registrationForm = {
      full_name: 'Alumno Test',
      email: 'alumno@example.com',
      phone: '11 2596 0900',
    };

    await component.submitRegistration();

    expect(component.registrationSuccess).toBe(true);
    expect(analytics.capture).toHaveBeenCalledWith('generate_lead', {
      form_name: 'course_preinscription',
      method: 'form',
      course_slug: 'slug-course-b',
      course_id: 'course-b',
    });
    const payload = analytics.capture.mock.calls[0][1];
    expect(JSON.stringify(payload)).not.toContain('alumno@example.com');
    expect(JSON.stringify(payload)).not.toContain('11 2596 0900');
  });
});
