import { Injectable, inject } from '@angular/core';
import { CourseRepository, CourseQueryOptions } from '../../domain/repositories/course.repository';
import { Course, CourseModule, StudentEnrollment, CourseInstructor, CourseModuleContent } from '../../domain/entities/course.entity';
import { TenantScopedQueryService } from '@app/core/infrastructure/supabase/tenant-scoped-query.service';

const isUUID = (id?: string | null): boolean => {
  return !!id && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id);
};

function assertUuid(id: string, label: string): void {
  if (!isUUID(id)) {
    throw new Error(`Invalid ${label} id: ${id}`);
  }
}

function createUuid(): string {
  return crypto.randomUUID();
}

@Injectable({ providedIn: 'root' })
export class SupabaseCourseRepository extends CourseRepository {
  private scoped = inject(TenantScopedQueryService);

  async getAll(options: CourseQueryOptions = {}): Promise<Course[]> {
    let query = this.scoped.withTenantScope(
      this.scoped.from('courses').select('*')
    );

    if (!options.includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as Course[];
  }

  async getBySlug(slug: string): Promise<Course | null> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('courses').select('*')
    )
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (error) throw error;
    return data as Course | null;
  }

  async getById(id: string): Promise<Course | null> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('courses').select('*')
    )
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data as Course | null;
  }

  async create(course: Partial<Course>): Promise<Course> {
    const { data, error } = await this.scoped
      .from('courses')
      .insert(this.scoped.withTenant(course))
      .select()
      .single();

    if (error) throw error;
    return data as Course;
  }

  async update(id: string, course: Partial<Course>): Promise<Course> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('courses').update(course)
    )
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data as Course;
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.scoped
      .withTenantScope(this.scoped.from('courses').delete())
      .eq('id', id);
    if (error) throw error;
  }

  async getModules(courseId: string): Promise<CourseModule[]> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('course_modules').select('*')
    )
      .eq('course_id', courseId)
      .order('order_index', { ascending: true });

    if (error) throw error;
    return (data || []) as CourseModule[];
  }

  async saveModules(
    courseId: string,
    modules: Partial<CourseModule>[],
    tenantId?: string
  ): Promise<CourseModule[]> {
    assertUuid(courseId, 'course');
    const tid = tenantId ?? this.scoped.getTenantId();
    const existing = await this.getModules(courseId);
    const existingIds = new Set(existing.map((module) => module.id));

    const suppliedIds = modules
      .map((module) => module.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    for (const id of suppliedIds) {
      assertUuid(id, 'module');
      if (!existingIds.has(id)) {
        throw new Error(`Module ${id} does not belong to course ${courseId}`);
      }
    }

    const resolvedIds = modules.map((module) =>
      isUUID(module.id) ? module.id! : createUuid()
    );
    if (new Set(resolvedIds).size !== resolvedIds.length) {
      throw new Error('Duplicate module ids in payload');
    }

    if (modules.length > 0) {
      const toUpsert = modules.map((module, index) => {
        const payload: Record<string, unknown> = {
          id: resolvedIds[index],
          course_id: courseId,
          tenant_id: tid,
          order_index: index + 1,
        };
        if (module.title !== undefined) payload['title'] = module.title;
        if (module.description !== undefined) payload['description'] = module.description;
        if (module.unlock_date !== undefined) payload['unlock_date'] = module.unlock_date;
        return payload;
      });

      // Upsert first so a failed write never deletes the existing syllabus.
      const { error: upsertError } = await this.scoped.from('course_modules').upsert(toUpsert);
      if (upsertError) throw upsertError;
    }

    let deleteQuery = this.scoped
      .withTenantScope(this.scoped.from('course_modules').delete())
      .eq('course_id', courseId);
    if (resolvedIds.length > 0) {
      deleteQuery = deleteQuery.not('id', 'in', `(${resolvedIds.join(',')})`);
    }
    const { error: deleteError } = await deleteQuery;
    if (deleteError) throw deleteError;

    if (modules.length === 0) return [];

    const { data, error } = await this.scoped
      .from('course_modules')
      .select('*')
      .eq('course_id', courseId)
      .order('order_index', { ascending: true });
    if (error) throw error;
    return (data || []) as CourseModule[];
  }

  async enrollStudent(enrollment: StudentEnrollment): Promise<StudentEnrollment> {
    const id = isUUID(enrollment.id) ? enrollment.id! : createUuid();
    const tenantId = this.scoped.getTenantId();
    const payload = this.buildEnrollmentPayload(enrollment, id, tenantId);

    // Public (anon) enrollment has column-level INSERT but no SELECT/RETURNING.
    // Insert without `.select()` and return the deterministic record locally.
    const { error } = await this.scoped.from('course_enrollments').insert([payload]);
    if (error) throw error;

    return {
      ...enrollment,
      id,
      tenant_id: tenantId,
    };
  }

  private buildEnrollmentPayload(
    enrollment: StudentEnrollment,
    id: string,
    tenantId: string
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      id,
      course_id: enrollment.course_id,
      full_name: enrollment.full_name,
      email: enrollment.email,
      status: enrollment.status,
      tenant_id: tenantId,
    };

    const optionalKeys: ReadonlyArray<keyof StudentEnrollment> = [
      'user_id',
      'phone',
      'agreed_price',
      'installments_count',
      'installment_amount',
      'installments_paid',
      'next_due_date',
      'expires_at',
      'payment_plan_status',
      'notes',
      'updated_at',
      'created_at',
    ];
    for (const key of optionalKeys) {
      const value = enrollment[key];
      if (value !== undefined) {
        payload[key] = value;
      }
    }
    return payload;
  }

  async getEnrollments(): Promise<StudentEnrollment[]> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('course_enrollments').select(`
        *,
        course:courses(id, title)
      `)
    ).order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as unknown as StudentEnrollment[];
  }

  async assignInstructors(courseId: string, instructorIds: string[], tenantId?: string): Promise<void> {
    assertUuid(courseId, 'course');
    const tid = tenantId ?? this.scoped.getTenantId();
    const uniqueInstructorIds = Array.from(new Set(instructorIds.filter((id) => !!id)));
    for (const id of uniqueInstructorIds) {
      assertUuid(id, 'instructor');
    }

    if (uniqueInstructorIds.length > 0) {
      const toUpsert = uniqueInstructorIds.map((id) => ({
        course_id: courseId,
        instructor_id: id,
        tenant_id: tid,
      }));
      const { error: upsertError } = await this.scoped
        .from('course_instructors')
        .upsert(toUpsert, { onConflict: 'course_id,instructor_id' });
      if (upsertError) throw upsertError;
    }

    let deleteQuery = this.scoped
      .withTenantScope(this.scoped.from('course_instructors').delete())
      .eq('course_id', courseId);
    if (uniqueInstructorIds.length > 0) {
      deleteQuery = deleteQuery.not(
        'instructor_id',
        'in',
        `(${uniqueInstructorIds.join(',')})`
      );
    }
    const { error: deleteError } = await deleteQuery;
    if (deleteError) throw deleteError;
  }

  async getCourseInstructors(courseId: string): Promise<CourseInstructor[]> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('course_instructors').select('*')
    ).eq('course_id', courseId);

    if (error) throw error;
    return (data || []) as CourseInstructor[];
  }

  async getModuleContents(moduleId: string): Promise<CourseModuleContent[]> {
    const { data, error } = await this.scoped.withTenantScope(
      this.scoped.from('course_lessons').select('*')
    ).eq('module_id', moduleId)
      .order('order_index', { ascending: true });

    if (error) throw error;
    return (data || []) as CourseModuleContent[];
  }

  async saveModuleContents(
    moduleId: string,
    contents: Partial<CourseModuleContent>[],
    tenantId?: string
  ): Promise<CourseModuleContent[]> {
    assertUuid(moduleId, 'module');
    const tid = tenantId ?? this.scoped.getTenantId();

    const { data: moduleRow, error: moduleError } = await this.scoped
      .withTenantScope(this.scoped.from('course_modules').select('id'))
      .eq('id', moduleId)
      .maybeSingle();
    if (moduleError) throw moduleError;
    if (!moduleRow) {
      throw new Error(`Module ${moduleId} not found or not accessible`);
    }

    const existing = await this.getModuleContents(moduleId);
    const existingIds = new Set(existing.map((content) => content.id));

    const suppliedIds = contents
      .map((content) => content.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    for (const id of suppliedIds) {
      assertUuid(id, 'content');
      if (!existingIds.has(id)) {
        throw new Error(`Content ${id} does not belong to module ${moduleId}`);
      }
    }

    const resolvedIds = contents.map((content) =>
      isUUID(content.id) ? content.id! : createUuid()
    );
    if (new Set(resolvedIds).size !== resolvedIds.length) {
      throw new Error('Duplicate content ids in payload');
    }

    if (contents.length > 0) {
      const toUpsert = contents.map((content, index) => {
        const payload: Record<string, unknown> = {
          id: resolvedIds[index],
          module_id: moduleId,
          tenant_id: tid,
          order_index: index + 1,
        };
        if (content.type !== undefined) payload['type'] = content.type;
        if (content.title !== undefined) payload['title'] = content.title;
        if (content.url !== undefined) payload['url'] = content.url;
        if (content.metadata !== undefined) payload['metadata'] = content.metadata;
        return payload;
      });

      // Upsert first so a failed write never deletes existing contents.
      const { error: upsertError } = await this.scoped.from('course_lessons').upsert(toUpsert);
      if (upsertError) throw upsertError;
    }

    let deleteQuery = this.scoped
      .withTenantScope(this.scoped.from('course_lessons').delete())
      .eq('module_id', moduleId);
    if (resolvedIds.length > 0) {
      deleteQuery = deleteQuery.not('id', 'in', `(${resolvedIds.join(',')})`);
    }
    const { error: deleteError } = await deleteQuery;
    if (deleteError) throw deleteError;

    if (contents.length === 0) return [];

    const { data, error } = await this.scoped
      .from('course_lessons')
      .select('*')
      .eq('module_id', moduleId)
      .order('order_index', { ascending: true });
    if (error) throw error;
    return (data || []) as CourseModuleContent[];
  }
}
