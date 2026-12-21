import { TestBed } from '@angular/core/testing';
import { SupabaseCourseRepository } from './supabase-course.repository';
import { TenantScopedQueryService } from '@app/core/infrastructure/supabase/tenant-scoped-query.service';
import {
  CourseModule,
  StudentEnrollment,
} from '../../domain/entities/course.entity';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const FOREIGN_MODULE_ID = '33333333-3333-4333-8333-333333333333';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createQuery() {
  const query: Record<string, jest.Mock> = {};
  query['select'] = jest.fn(() => query);
  query['eq'] = jest.fn(() => query);
  query['not'] = jest.fn(() => query);
  query['update'] = jest.fn(() => query);
  query['delete'] = jest.fn(() => query);
  query['order'] = jest.fn().mockResolvedValue({ data: [], error: null });
  query['maybeSingle'] = jest.fn().mockResolvedValue({ data: null, error: null });
  query['single'] = jest.fn().mockResolvedValue({ data: null, error: null });
  query['insert'] = jest.fn().mockResolvedValue({ error: null });
  query['upsert'] = jest.fn().mockResolvedValue({ error: null });
  return query;
}

describe('SupabaseCourseRepository', () => {
  let repository: SupabaseCourseRepository;
  let query: Record<string, jest.Mock>;
  let scopedMock: {
    client: Record<string, never>;
    getTenantId: jest.Mock;
    shouldScopeByTenant: jest.Mock;
    from: jest.Mock;
    withTenantScope: jest.Mock;
    withTenant: jest.Mock;
  };

  beforeEach(() => {
    query = createQuery();
    scopedMock = {
      client: {},
      getTenantId: jest.fn().mockReturnValue(TENANT_ID),
      shouldScopeByTenant: jest.fn().mockReturnValue(true),
      from: jest.fn().mockReturnValue(query),
      withTenantScope: jest.fn((builder: unknown) => builder),
      withTenant: jest.fn((payload: Record<string, unknown>) => ({
        ...payload,
        tenant_id: TENANT_ID,
      })),
    };

    TestBed.configureTestingModule({
      providers: [
        SupabaseCourseRepository,
        { provide: TenantScopedQueryService, useValue: scopedMock },
      ],
    });

    repository = TestBed.inject(SupabaseCourseRepository);
  });

  it('getAll filtra solo activos por defecto y permite incluir inactivos para admin', async () => {
    await repository.getAll();
    expect(query['eq']).toHaveBeenCalledWith('is_active', true);

    query['eq'].mockClear();
    await repository.getAll({ includeInactive: true });
    expect(query['eq']).not.toHaveBeenCalledWith('is_active', true);
  });

  it('getAll propaga el error de la consulta', async () => {
    const dbError = new Error('boom');
    query['order'].mockResolvedValueOnce({ data: null, error: dbError });
    await expect(repository.getAll()).rejects.toBe(dbError);
  });

  it('enrollStudent inserta sin RETURNING (compatible con anon) y devuelve el registro local', async () => {
    const enrollment: StudentEnrollment = {
      course_id: COURSE_ID,
      full_name: 'Ana Pérez',
      email: 'ana@example.com',
      phone: '1122334455',
      status: 'pending',
    };

    const result = await repository.enrollStudent(enrollment);

    expect(query['select']).not.toHaveBeenCalled();
    expect(query['single']).not.toHaveBeenCalled();
    expect(query['insert']).toHaveBeenCalledTimes(1);

    const payload = query['insert'].mock.calls[0][0][0] as Record<string, unknown>;
    expect(payload['id']).toMatch(UUID_PATTERN);
    expect(payload).toMatchObject({
      course_id: COURSE_ID,
      full_name: 'Ana Pérez',
      email: 'ana@example.com',
      phone: '1122334455',
      status: 'pending',
      tenant_id: TENANT_ID,
    });
    expect(result.id).toBe(payload['id']);
    expect(result.tenant_id).toBe(TENANT_ID);
  });

  it('enrollStudent no incluye claves opcionales indefinidas', async () => {
    await repository.enrollStudent({
      course_id: COURSE_ID,
      full_name: 'Ana',
      email: 'ana@example.com',
      status: 'pending',
    });
    const payload = query['insert'].mock.calls[0][0][0] as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(payload, 'user_id')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload, 'notes')).toBe(false);
  });

  it('enrollStudent propaga el error de inserción', async () => {
    const err = new Error('rls denied');
    query['insert'].mockResolvedValueOnce({ error: err });
    await expect(
      repository.enrollStudent({
        course_id: COURSE_ID,
        full_name: 'Ana',
        email: 'ana@example.com',
        status: 'pending',
      }),
    ).rejects.toBe(err);
  });

  it('saveModules rechaza módulos ajenos sin escribir ni borrar nada', async () => {
    query['order'].mockResolvedValueOnce({
      data: [{ id: '44444444-4444-4444-8444-444444444444', course_id: COURSE_ID } as CourseModule],
      error: null,
    });

    await expect(
      repository.saveModules(COURSE_ID, [{ id: FOREIGN_MODULE_ID, title: 'Ajeno' }]),
    ).rejects.toThrow('does not belong to course');

    expect(query['upsert']).not.toHaveBeenCalled();
    expect(query['delete']).not.toHaveBeenCalled();
  });

  it('saveModules valida el UUID del curso antes de consultar', async () => {
    await expect(repository.saveModules('not-a-uuid', [])).rejects.toThrow('Invalid course id');
    expect(scopedMock.from).not.toHaveBeenCalled();
  });

  it('saveModules hace upsert antes de borrar y conserva unlock_date omitido', async () => {
    const moduleId = '44444444-4444-4444-8444-444444444444';
    const existing: CourseModule = {
      id: moduleId,
      course_id: COURSE_ID,
      title: 'Viejo título',
      description: 'Desc',
      order_index: 1,
      unlock_date: '2027-01-01T00:00:00.000Z',
    };

    query['order']
      .mockResolvedValueOnce({ data: [existing], error: null }) // getModules
      .mockResolvedValueOnce({
        data: [{ ...existing, title: 'Nuevo título' }],
        error: null,
      }); // relectura ordenada

    const saved = await repository.saveModules(COURSE_ID, [
      { id: moduleId, title: 'Nuevo título' },
    ]);

    expect(query['upsert']).toHaveBeenCalledTimes(1);
    const upsertPayload = query['upsert'].mock.calls[0][0][0] as Record<string, unknown>;
    expect(upsertPayload).toMatchObject({
      id: moduleId,
      course_id: COURSE_ID,
      tenant_id: TENANT_ID,
      title: 'Nuevo título',
      order_index: 1,
    });
    expect(upsertPayload).not.toHaveProperty('unlock_date');
    expect(query['delete']).toHaveBeenCalledTimes(1);
    expect(query['delete'].mock.invocationCallOrder[0]).toBeGreaterThan(
      query['upsert'].mock.invocationCallOrder[0],
    );
    expect(saved).toHaveLength(1);
  });
});
