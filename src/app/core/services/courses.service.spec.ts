import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CoursesService, CourseChangeEvent } from './courses.service';
import { CourseRepository } from '@app/features/courses/domain/repositories/course.repository';
import { LoggerService } from './logger.service';
import { TenantService } from './tenant.service';
import { SupabaseService } from './supabase.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { Course } from '@app/features/courses/domain/entities/course.entity';

describe('CoursesService realtime/cache', () => {
  let service: CoursesService;
  let onCallback: ((payload: unknown) => void) | undefined;
  let channelMock: { on: jest.Mock; subscribe: jest.Mock; unsubscribe: jest.Mock };
  let supabaseMock: { channel: jest.Mock; removeChannel: jest.Mock };
  let repositoryMock: { getAll: jest.Mock; update: jest.Mock; create: jest.Mock; delete: jest.Mock; getModules: jest.Mock; getModuleContents: jest.Mock };
  let supabaseServiceMock: { clearCacheForTable: jest.Mock };
  let loggerMock: { debug: jest.Mock; info: jest.Mock; warn: jest.Mock; error: jest.Mock };

  beforeEach(() => {
    loggerMock = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    onCallback = undefined;
    channelMock = {
      on: jest.fn().mockImplementation((_event: string, _config: unknown, cb: (payload: unknown) => void) => {
        onCallback = cb;
        return channelMock;
      }),
      subscribe: jest.fn().mockImplementation((cb: (status: string) => void) => {
        cb('SUBSCRIBED');
        return channelMock;
      }),
      unsubscribe: jest.fn(),
    };
    supabaseMock = {
      channel: jest.fn().mockReturnValue(channelMock),
      removeChannel: jest.fn().mockResolvedValue('ok'),
    };
    repositoryMock = {
      getAll: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      getModules: jest.fn().mockResolvedValue([]),
      getModuleContents: jest.fn().mockResolvedValue([]),
    };
    supabaseServiceMock = {
      clearCacheForTable: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        CoursesService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: CourseRepository, useValue: repositoryMock },
        { provide: LoggerService, useValue: loggerMock },
        { provide: TenantService, useValue: { getTenantId: () => 'tenant-1' } },
        { provide: SupabaseService, useValue: supabaseServiceMock },
        { provide: SUPABASE_CLIENT, useValue: supabaseMock },
      ],
    });

    service = TestBed.inject(CoursesService);
  });

  it('se suscribe a postgres_changes de courses y emite los cambios', () => {
    const events: CourseChangeEvent[] = [];
    const sub = service.watchCourseChanges().subscribe((event) => events.push(event));

    expect(supabaseMock.channel).toHaveBeenCalledWith('public:courses:tenant-1');
    expect(channelMock.on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ event: '*', schema: 'public', table: 'courses' }),
      expect.any(Function),
    );

    onCallback?.({
      eventType: 'UPDATE',
      new: { id: 'course-1', title: 'Título nuevo', tenant_id: 'tenant-1' },
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'UPDATE', courseId: 'course-1', source: 'realtime' });

    sub.unsubscribe();
    expect(supabaseMock.removeChannel).toHaveBeenCalledWith(channelMock);
  });

  it('ignora eventos de otro tenant', () => {
    const events: CourseChangeEvent[] = [];
    const sub = service.watchCourseChanges().subscribe((event) => events.push(event));

    onCallback?.({
      eventType: 'UPDATE',
      new: { id: 'course-2', title: 'Otro tenant', tenant_id: 'tenant-2' },
    });

    expect(events).toHaveLength(0);
    sub.unsubscribe();
  });

  it('updateCourse invalida la caché de courses y notifica el cambio local', async () => {
    const updated = { id: 'course-1', title: 'Actualizado', tenant_id: 'tenant-1' } as Course;
    repositoryMock.update.mockResolvedValue(updated);

    const events: CourseChangeEvent[] = [];
    const sub = service.watchCourseChanges().subscribe((event) => events.push(event));

    const result = await firstValueFrom(service.updateCourse('course-1', { title: 'Actualizado' }));

    expect(result.error).toBeNull();
    expect(result.data).toEqual(updated);
    expect(supabaseServiceMock.clearCacheForTable).toHaveBeenCalledWith('courses');
    expect(events.some((event) => event.source === 'local' && event.courseId === 'course-1')).toBe(true);

    sub.unsubscribe();
  });

  it('getCourses con fresh limpia la caché de courses antes de consultar', async () => {
    await firstValueFrom(service.getCourses({ fresh: true }));
    expect(supabaseServiceMock.clearCacheForTable).toHaveBeenCalledWith('courses');
  });

  it('getCourses reenvía includeInactive al repositorio', async () => {
    await firstValueFrom(service.getCourses({ includeInactive: true }));
    expect(repositoryMock.getAll).toHaveBeenCalledWith({ includeInactive: true });
  });

  it('getCourses propaga el error del repositorio sin romper el observable', async () => {
    const error = new Error('db down');
    repositoryMock.getAll.mockRejectedValueOnce(error);
    const result = await firstValueFrom(service.getCourses());
    expect(result.data).toEqual([]);
    expect(result.error).toBe(error);
  });

  it('getModulesByCourseId registra warn (no production_error) cuando falla la lectura recuperable', async () => {
    const error = new Error('modules unavailable');
    repositoryMock.getModules.mockRejectedValueOnce(error);

    const result = await firstValueFrom(service.getModulesByCourseId('course-1'));

    expect(result).toEqual({ data: [], error });
    expect(loggerMock.warn).toHaveBeenCalledWith('Failed to fetch modules for course: course-1', error);
    expect(loggerMock.error).not.toHaveBeenCalled();
  });

  it('getModuleContents registra warn (no production_error) cuando falla la lectura de lecciones', async () => {
    const error = new Error('permission denied for table course_enrollments');
    repositoryMock.getModuleContents.mockRejectedValueOnce(error);

    const result = await firstValueFrom(service.getModuleContents('module-1'));

    expect(result).toEqual({ data: [], error });
    expect(loggerMock.warn).toHaveBeenCalledWith('Failed to fetch contents for module: module-1', error);
    expect(loggerMock.error).not.toHaveBeenCalled();
  });
});
