import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { from, Observable, of, forkJoin, Subject } from 'rxjs';
import { map, catchError, switchMap } from 'rxjs/operators';
import {
  Course, 
  CourseModule, 
  StudentEnrollment, 
  CourseModuleContent, 
  CourseExamQuestion, 
  CourseExamSubmission,
  EnrollmentStatus 
} from '@app/features/courses/domain/entities/course.entity';
import { CourseRepository } from '@app/features/courses/domain/repositories/course.repository';
import { LoggerService } from './logger.service';
import { TenantService } from './tenant.service';
import { SupabaseService } from './supabase.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';
import { environment } from '@env/environment';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
    buildPostgrestContainsPattern,
    buildPostgrestOr,
} from '@app/core/utils/postgrest-filter.util';

export type { Course, CourseModule as Module, StudentEnrollment, CourseModuleContent, CourseExamQuestion, CourseExamSubmission, EnrollmentStatus };

export interface CourseChangeEvent {
    type: 'INSERT' | 'UPDATE' | 'DELETE';
    courseId: string;
    source: 'realtime' | 'broadcast' | 'local';
    course?: Partial<Course>;
}

const COURSE_BROADCAST_CHANNEL = 'arecofix:courses';

@Injectable({
    providedIn: 'root'
})
export class CoursesService {
    private repository = inject(CourseRepository);
    private logger = inject(LoggerService);
    private tenantService = inject(TenantService);
    private supabaseService = inject(SupabaseService);
    private supabase = inject(SUPABASE_CLIENT);
    private platformId = inject(PLATFORM_ID);

    private readonly courseChangesSubject = new Subject<CourseChangeEvent>();
    private realtimeChannel: RealtimeChannel | null = null;
    private broadcastChannel: BroadcastChannel | null = null;
    private courseWatchers = 0;

    /**
     * Emite cuando un curso cambia por Realtime (UPDATE/INSERT/DELETE), por
     * BroadcastChannel (mutaciones del admin en otra pestaña del mismo navegador)
     * o por una mutación local de este servicio.
     */
    watchCourseChanges(): Observable<CourseChangeEvent> {
        return new Observable<CourseChangeEvent>((subscriber) => {
            this.acquireCourseWatchers();
            const subscription = this.courseChangesSubject.subscribe(subscriber);
            return () => {
                subscription.unsubscribe();
                this.releaseCourseWatchers();
            };
        });
    }

    /** Fuerza un GET fresco de cursos evitando la caché HTTP en memoria de 60s. */
    getCourses(options: { fresh?: boolean; includeInactive?: boolean } = {}): Observable<{ data: Course[], error: unknown }> {
        if (options.fresh !== false) {
            this.supabaseService.clearCacheForTable('courses');
        }
        return from(this.repository.getAll({ includeInactive: options.includeInactive })).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error('Failed to fetch courses', error);
                return of({ data: [], error });
            })
        );
    }

    getCourseBySlug(slug: string): Observable<{ data: Course | null, error: unknown }> {
        this.supabaseService.clearCacheForTable('courses');
        return from(this.repository.getBySlug(slug)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to fetch course by slug: ${slug}`, error);
                return of({ data: null, error });
            })
        );
    }

    getCourseById(id: string): Observable<{ data: Course | null, error: unknown }> {
        this.supabaseService.clearCacheForTable('courses');
        return from(this.repository.getById(id)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to fetch course by id: ${id}`, error);
                return of({ data: null, error });
            })
        );
    }

    createCourse(course: Partial<Course>): Observable<{ data: Course | null, error: unknown }> {
        this.logger.debug('Creating new course', course);
        return from(this.repository.create(course)).pipe(
            map(data => {
                this.publishCourseChange({ type: 'INSERT', courseId: data.id, source: 'local', course: data });
                return { data, error: null };
            }),
            catchError(error => {
                this.logger.error('Failed to create course', error);
                return of({ data: null, error });
            })
        );
    }

    updateCourse(id: string, course: Partial<Course>): Observable<{ data: Course | null, error: unknown }> {
        this.logger.debug(`Updating course: ${id}`, course);
        return from(this.repository.update(id, course)).pipe(
            map(data => {
                this.publishCourseChange({ type: 'UPDATE', courseId: id, source: 'local', course: data });
                return { data, error: null };
            }),
            catchError(error => {
                this.logger.error(`Failed to update course: ${id}`, error);
                return of({ data: null, error });
            })
        );
    }

    deleteCourse(id: string): Observable<{ error: unknown }> {
        this.logger.debug(`Deleting course: ${id}`);
        return from(this.repository.delete(id)).pipe(
            map(() => {
                this.publishCourseChange({ type: 'DELETE', courseId: id, source: 'local' });
                return { error: null };
            }),
            catchError(error => {
                this.logger.error(`Failed to delete course: ${id}`, error);
                return of({ error });
            })
        );
    }

    // --- Realtime / invalidación de caché ---

    private acquireCourseWatchers(): void {
        this.courseWatchers += 1;
        if (this.courseWatchers > 1) return;
        this.openBroadcastChannel();
        this.openRealtimeChannel();
    }

    private releaseCourseWatchers(): void {
        this.courseWatchers = Math.max(0, this.courseWatchers - 1);
        if (this.courseWatchers > 0) return;
        this.closeRealtimeChannel();
        this.closeBroadcastChannel();
    }

    private openRealtimeChannel(): void {
        if (!isPlatformBrowser(this.platformId) || environment.enableRealtime === false) return;
        if (this.realtimeChannel) return;

        const tenantId = this.tenantService.getTenantId();
        const scoped = !!tenantId && tenantId !== TENANT_CONSTANTS.FALLBACK_ID;
        const channelName = `public:courses:${scoped ? tenantId : 'all'}`;

        try {
            // Sin filtro server-side: los filtros por columnas no-PK impiden
            // recibir DELETE (old solo trae la PK). RLS ya limita las filas y el
            // tenant se valida en el handler.
            const channel = this.supabase
                .channel(channelName)
                .on(
                    'postgres_changes',
                    {
                        event: '*',
                        schema: 'public',
                        table: 'courses',
                    },
                    (payload) => {
                        const p = payload as unknown as {
                            eventType?: string;
                            new?: Partial<Course>;
                            old?: Partial<Course>;
                        };
                        const row = p.eventType === 'DELETE' ? p.old : p.new;
                        if (p.eventType !== 'DELETE' && scoped && row?.tenant_id && row.tenant_id !== tenantId) return;
                        const type = (p.eventType ?? 'UPDATE') as CourseChangeEvent['type'];
                        this.courseChangesSubject.next({
                            type,
                            courseId: row?.id ?? '',
                            source: 'realtime',
                            course: type === 'DELETE' ? undefined : (p.new as Partial<Course>),
                        });
                    },
                );

            this.realtimeChannel = channel;
            channel.subscribe((status, err) => {
                if (status === 'SUBSCRIBED') {
                    this.logger.info(`[CoursesRealtime] Subscribed to ${channelName}`);
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                    this.logger.warn(`[CoursesRealtime] ${status} on ${channelName}`, err);
                }
            });
        } catch (error) {
            this.realtimeChannel = null;
            this.logger.warn('[CoursesRealtime] Could not open channel', error);
        }
    }

    private closeRealtimeChannel(): void {
        const channel = this.realtimeChannel;
        this.realtimeChannel = null;
        if (!channel) return;
        try {
            void this.supabase.removeChannel(channel);
        } catch {
            // El cliente pudo haber sido destruido durante el teardown.
        }
    }

    private openBroadcastChannel(): void {
        if (!isPlatformBrowser(this.platformId) || typeof BroadcastChannel === 'undefined') return;
        if (this.broadcastChannel) return;
        try {
            const channel = new BroadcastChannel(COURSE_BROADCAST_CHANNEL);
            channel.onmessage = (event: MessageEvent) => {
                const data = event.data as { type?: string; courseId?: string } | null;
                if (!data || data.type !== 'courses:changed') return;
                this.courseChangesSubject.next({
                    type: 'UPDATE',
                    courseId: data.courseId ?? '',
                    source: 'broadcast',
                });
            };
            this.broadcastChannel = channel;
        } catch {
            this.broadcastChannel = null;
        }
    }

    private closeBroadcastChannel(): void {
        const channel = this.broadcastChannel;
        this.broadcastChannel = null;
        if (!channel) return;
        try {
            channel.close();
        } catch {
            // Ignorar errores de cierre.
        }
    }

    private publishCourseChange(event: CourseChangeEvent): void {
        this.supabaseService.clearCacheForTable('courses');
        this.courseChangesSubject.next(event);

        // Avisa a otras pestañas del mismo navegador aunque Realtime no esté
        // configurado en la publicación supabase_realtime o falle el socket.
        if (!isPlatformBrowser(this.platformId) || typeof BroadcastChannel === 'undefined') return;
        try {
            const sender = this.broadcastChannel ?? new BroadcastChannel(COURSE_BROADCAST_CHANNEL);
            sender.postMessage({ type: 'courses:changed', courseId: event.courseId });
            if (sender !== this.broadcastChannel) sender.close();
        } catch {
            // BroadcastChannel puede no estar disponible en contextos restringidos.
        }
    }

    // --- Modules ---

    getModulesByCourseId(courseId: string): Observable<{ data: CourseModule[], error: unknown }> {
        return from(this.repository.getModules(courseId)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                // Callers (public course detail / campus) recover with empty/previous data.
                this.logger.warn(`Failed to fetch modules for course: ${courseId}`, error);
                return of({ data: [], error });
            })
        );
    }

    saveModules(courseId: string, modules: Partial<CourseModule>[]): Observable<{ data: CourseModule[], error: unknown }> {
        const tenantId = this.tenantService.getTenantId();
        return from(this.repository.saveModules(courseId, modules, tenantId)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to save modules for course: ${courseId}`, error);
                return of({ data: [], error });
            })
        );
    }

    /**
     * Updates unlock_date for drip content gating on a single module.
     * dateOrAction: ISO string, 'now' (sets to current timestamp), or null (locks).
     */
    updateModuleUnlockDate(
        moduleId: string,
        dateOrAction: string | 'now' | null,
    ): Observable<{ data: CourseModule | null; error: unknown }> {
        const unlock_date =
            dateOrAction === 'now'
                ? new Date().toISOString()
                : dateOrAction;

        return from(
            this.supabase
                .from('course_modules')
                .update({ unlock_date })
                .eq('id', moduleId)
                .select()
                .single(),
        ).pipe(
            map(({ data, error }) => {
                if (error) throw error;
                return { data: data as CourseModule, error: null };
            }),
            catchError((error) => {
                this.logger.error(`Failed to update unlock_date for module ${moduleId}`, error);
                return of({ data: null, error });
            }),
        );
    }

    // --- Student Enrollments ---

    async registerStudent(data: {
        course_id: string;
        full_name: string;
        email: string;
        phone?: string;
        user_id?: string;
        course_title?: string;
    }): Promise<{ data: StudentEnrollment | null, error: unknown }> {
        try {
            const trimmedEmail = (data.email || '').trim().toLowerCase();
            const enrollment: StudentEnrollment = {
                course_id: data.course_id,
                user_id: data.user_id || null,
                full_name: data.full_name,
                email: trimmedEmail,
                phone: data.phone || '',
                status: 'pending',
                tenant_id: this.tenantService.getTenantId(),
                created_at: new Date().toISOString()
            };
            
            // 1. Save to course_enrollments
            const result = await this.repository.enrollStudent(enrollment);

            // 2. Secondary notification to contact_messages
            const contactResult = await this.supabase.from('contact_messages').insert({
                name: data.full_name,
                email: trimmedEmail,
                phone: data.phone || '',
                subject: 'Nueva Inscripción a Curso',
                message: `Se ha registrado una nueva inscripción.\nCurso: ${data.course_title || 'N/A'}\nEmail: ${trimmedEmail}\nTel: ${data.phone || ''}`,
                is_read: false,
                tenant_id: this.tenantService.getTenantId()
            });
            if (contactResult.error) {
                this.logger.warn('Failed to create contact_messages notification for enrollment', contactResult.error);
            }

            // 3. Admin notification (best-effort: depends on view/trigger permissions)
            const adminResult = await this.supabase.from('admin_notifications').insert({
                title: '🎓 Nueva Inscripción a Curso',
                message: `${data.full_name} se ha inscripto al curso de ${data.course_title || 'N/A'}.`,
                type: 'info',
                source: 'academy',
                is_read: false,
                tenant_id: this.tenantService.getTenantId()
            });
            if (adminResult.error) {
                this.logger.warn('Failed to create admin_notifications entry for enrollment', adminResult.error);
            }

            this.supabaseService.clearCacheForTable('course_enrollments');
            return { data: result, error: null };
        } catch (error) {
            this.logger.error('Error registering student', error);
            return { data: null, error };
        }
    }

    getEnrollments(): Observable<{ data: StudentEnrollment[], error: unknown }> {
        return from(this.repository.getEnrollments()).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error('Failed to fetch enrollments', error);
                return of({ data: [], error });
            })
        );
    }

    /**
     * Resolves confirmed courses for the student using dual identity check:
     * lower(email) = :email OR user_id = :userId.
     */
    getUserEnrolledCourses(email?: string, userId?: string): Observable<{ data: StudentEnrollment[], error: unknown }> {
        const tenantId = this.tenantService.getTenantId();
        const trimmedEmail = (email || '').trim().toLowerCase();
        
        let query = this.supabase.from('course_enrollments').select(`
            *,
            course:courses(id, title, slug, image_url, short_description, unlock_strategy, is_active)
        `)
        .in('status', ['confirmed', 'in_progress', 'completed'])
        .order('created_at', { ascending: false });

        if (trimmedEmail && userId) {
            query = query.or(buildPostgrestOr([
                { column: 'email', operator: 'ilike', value: trimmedEmail },
                { column: 'user_id', operator: 'eq', value: userId },
            ]));
        } else if (userId) {
            query = query.eq('user_id', userId);
        } else if (trimmedEmail) {
            query = query.ilike('email', trimmedEmail);
        }

        if (tenantId && tenantId !== TENANT_CONSTANTS.FALLBACK_ID) {
            query = query.eq('tenant_id', tenantId);
        }

        return from(query).pipe(
            map(({ data, error }) => {
                if (error) throw error;
                return { data: (data || []) as StudentEnrollment[], error: null };
            }),
            catchError(error => {
                this.logger.error('Failed to fetch user enrolled courses', error);
                return of({ data: [], error });
            })
        );
    }

    searchUsersByEmail(query: string): Observable<{ data: unknown[], error: unknown }> {
        const trimmed = (query || '').trim();
        let dbQuery = this.supabase.from('profiles')
            .select('id, email, first_name, last_name, phone, avatar_url, role')
            .limit(100);
            
        const tenantId = this.tenantService.getTenantId();
        if (tenantId && tenantId !== TENANT_CONSTANTS.FALLBACK_ID) {
            dbQuery = dbQuery.eq('tenant_id', tenantId);
        }

        if (trimmed) {
            const pattern = buildPostgrestContainsPattern(trimmed);
            dbQuery = dbQuery.or(buildPostgrestOr([
                { column: 'email', operator: 'ilike', value: pattern },
                { column: 'first_name', operator: 'ilike', value: pattern },
                { column: 'last_name', operator: 'ilike', value: pattern },
            ]));
        }

        return from(dbQuery).pipe(
            map(({ data, error }) => {
                if (error) throw error;
                return { data: data || [], error: null };
            }),
            catchError(error => {
                this.logger.error('Failed to search users', error);
                return of({ data: [], error });
            })
        );
    }

    /**
     * Checks in course_enrollments if a confirmed enrollment exists for the given course
     * via email OR user_id.
     */
    async checkEnrollment(courseId: string, email?: string, userId?: string): Promise<{ enrolled: boolean, error: unknown }> {
        const trimmedEmail = (email || '').trim().toLowerCase();
        let query = this.supabase
            .from('course_enrollments')
            .select('id, status')
            .eq('course_id', courseId)
            .in('status', ['confirmed', 'in_progress', 'completed']);

        if (trimmedEmail && userId) {
            query = query.or(buildPostgrestOr([
                { column: 'email', operator: 'ilike', value: trimmedEmail },
                { column: 'user_id', operator: 'eq', value: userId },
            ]));
        } else if (userId) {
            query = query.eq('user_id', userId);
        } else if (trimmedEmail) {
            query = query.ilike('email', trimmedEmail);
        } else {
            return { enrolled: false, error: 'No user identification provided' };
        }

        const { data, error } = await query.limit(1);
        if (error) {
            this.logger.error('checkEnrollment failed', error);
            return { enrolled: false, error };
        }
        return { enrolled: !!(data && data.length > 0), error: null };
    }

    /**
     * Enrolls a student manually with deduplication and dual identity linkage.
     */
    async enrollStudentManually(
        courseId: string, 
        email: string, 
        fullName: string, 
        phone?: string, 
        userId?: string
    ): Promise<{ data: StudentEnrollment | null, error: unknown }> {
        const trimmedEmail = (email || '').trim().toLowerCase();
        
        try {
            let query = this.supabase
                .from('course_enrollments')
                .select('id')
                .eq('course_id', courseId);

            if (trimmedEmail && userId) {
                query = query.or(buildPostgrestOr([
                    { column: 'email', operator: 'ilike', value: trimmedEmail },
                    { column: 'user_id', operator: 'eq', value: userId },
                ]));
            } else if (userId) {
                query = query.eq('user_id', userId);
            } else {
                query = query.ilike('email', trimmedEmail);
            }

            const { data: existing, error: findError } = await query.limit(1);
            if (findError) throw findError;

            if (existing && existing.length > 0) {
                // Update existing record
                const enrollmentUpdate: Record<string, unknown> = {
                    status: 'confirmed',
                    full_name: fullName,
                };
                if (userId) enrollmentUpdate['user_id'] = userId;
                if (trimmedEmail) enrollmentUpdate['email'] = trimmedEmail;
                if (phone !== undefined) enrollmentUpdate['phone'] = phone;

                const { data: updated, error: updateErr } = await this.supabase
                    .from('course_enrollments')
                    .update(enrollmentUpdate)
                    .eq('id', existing[0].id)
                    .select()
                    .single();

                if (updateErr) {
                    this.logger.error('Failed to update existing enrollment', updateErr);
                    return { data: null, error: updateErr };
                }

                this.supabaseService.clearCacheForTable('course_enrollments');
                return { data: updated as StudentEnrollment, error: null };
            }

            // Insert new enrollment
            const enrollment: StudentEnrollment = {
                course_id: courseId,
                full_name: fullName,
                email: trimmedEmail,
                phone: phone || '',
                status: 'confirmed',
                tenant_id: this.tenantService.getTenantId(),
                created_at: new Date().toISOString()
            };
            if (userId) {
                enrollment.user_id = userId;
            }
            
            const result = await this.repository.enrollStudent(enrollment);
            this.supabaseService.clearCacheForTable('course_enrollments');
            return { data: result, error: null };
        } catch (error) {
            this.logger.error('Failed to manually enroll student', error);
            return { data: null, error };
        }
    }

    async deleteEnrollment(id: string): Promise<{ error: unknown }> {
        const { error } = await this.supabase
            .from('course_enrollments')
            .delete()
            .eq('id', id);

        this.supabaseService.clearCacheForTable('course_enrollments');
        return { error };
    }

    async updateEnrollmentStatus(id: string, status: EnrollmentStatus): Promise<{ error: unknown }> {
        const { error } = await this.supabase
            .from('course_enrollments')
            .update({ status })
            .eq('id', id);

        this.supabaseService.clearCacheForTable('course_enrollments');
        return { error };
    }

    assignInstructors(courseId: string, instructorIds: string[]): Observable<{ error: unknown }> {
        const tenantId = this.tenantService.getTenantId();
        return from(this.repository.assignInstructors(courseId, instructorIds, tenantId)).pipe(
            map(() => ({ error: null })),
            catchError(error => {
                this.logger.error(`Failed to assign instructors to course: ${courseId}`, error);
                return of({ error });
            })
        );
    }

    getCourseInstructors(courseId: string): Observable<{ data: unknown[], error: unknown }> {
        return from(this.repository.getCourseInstructors(courseId)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to fetch instructors for course: ${courseId}`, error);
                return of({ data: [], error });
            })
        );
    }

    getModuleContents(moduleId: string): Observable<{ data: CourseModuleContent[], error: unknown }> {
        return from(this.repository.getModuleContents(moduleId)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                // Lesson contents are private/optional for public detail; the caller
                // renders modules without lessons instead of failing the page.
                this.logger.warn(`Failed to fetch contents for module: ${moduleId}`, error);
                return of({ data: [], error });
            })
        );
    }

    saveModuleContents(moduleId: string, contents: Partial<CourseModuleContent>[]): Observable<{ data: CourseModuleContent[], error: unknown }> {
        const tenantId = this.tenantService.getTenantId();
        return from(this.repository.saveModuleContents(moduleId, contents, tenantId)).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to save contents for module: ${moduleId}`, error);
                return of({ data: [], error });
            })
        );
    }

    /**
     * Loads all modules for a course AND their contents in parallel using forkJoin.
     */
    getModulesWithContents(courseId: string): Observable<{ data: (CourseModule & { contents: CourseModuleContent[] })[], error: unknown }> {
        return this.getModulesByCourseId(courseId).pipe(
            switchMap(modulesRes => {
                if (modulesRes.error || !modulesRes.data?.length) {
                    return of({ data: [], error: modulesRes.error });
                }
                const modules = modulesRes.data;
                const contentRequests = modules.map(mod =>
                    this.getModuleContents(mod.id)
                );
                return forkJoin(contentRequests).pipe(
                    map(allContents => {
                        const firstError = allContents.find((res) => res.error)?.error ?? null;
                        return {
                            data: modules.map((mod, i) => ({
                                ...mod,
                                contents: (allContents[i]?.data || []) as CourseModuleContent[]
                            })),
                            error: firstError
                        };
                    }),
                    catchError(err => {
                        this.logger.error(`Failed to load module contents for course: ${courseId}`, err);
                        return of({ data: modules.map(m => ({ ...m, contents: [] as CourseModuleContent[] })), error: err });
                    })
                );
            }),
            catchError(error => {
                this.logger.error(`Failed to load modules with contents for course: ${courseId}`, error);
                return of({ data: [], error });
            })
        );
    }

    // --- Exams ---
    
    getExamQuestions(contentId: string): Observable<{ data: CourseExamQuestion[], error: unknown }> {
        return from(this.supabase.rpc('get_exam_questions', { p_content_id: contentId })).pipe(
            map(res => ({ data: (res.data || []) as CourseExamQuestion[], error: res.error })),
            catchError(error => {
                this.logger.error(`Failed to get exam questions for content: ${contentId}`, error);
                return of({ data: [], error });
            })
        );
    }

    saveExamQuestions(contentId: string, questions: Partial<CourseExamQuestion>[]): Observable<{ data: CourseExamQuestion[], error: unknown }> {
        const tenantId = this.tenantService.getTenantId();
        const payload = questions.map(q => ({
            ...q,
            content_id: contentId,
            tenant_id: tenantId
        }));

        return from((async (): Promise<CourseExamQuestion[]> => {
            const { error: deleteError } = await this.supabase
                .from('course_exam_questions')
                .delete()
                .eq('content_id', contentId);
            if (deleteError) throw deleteError;

            if (payload.length === 0) return [];

            const { data, error } = await this.supabase
                .from('course_exam_questions')
                .insert(payload)
                .select();
            if (error) throw error;
            return (data || []) as CourseExamQuestion[];
        })()).pipe(
            map(data => ({ data, error: null })),
            catchError(error => {
                this.logger.error(`Failed to save exam questions for content: ${contentId}`, error);
                return of({ data: [], error });
            })
        );
    }

    submitExam(
        contentId: string, 
        answers: { question_id: string, selected_index: number }[]
    ): Observable<{ data: { score: number; passed: boolean; correct_answers: number; total_questions: number; progress?: unknown } | null, error: unknown }> {
        return from(this.supabase.rpc('submit_exam', { p_content_id: contentId, p_answers: answers })).pipe(
            map(res => {
                this.supabaseService.clearCacheForTable('course_progress');
                return { data: res.data, error: res.error };
            }),
            catchError(error => {
                this.logger.error(`Failed to submit exam for content: ${contentId}`, error);
                return of({ data: null, error });
            })
        );
    }

    getCourseProgress(courseId: string, email?: string): Observable<{ data: { progress: number, completed_contents: string[], certificate_id?: string } | null, error: unknown }> {
        const trimmedEmail = (email || '').trim().toLowerCase();
        let progressQuery = this.supabase
            .from('course_progress')
            .select('content_id')
            .eq('course_id', courseId);
        if (trimmedEmail) {
            progressQuery = progressQuery.eq('email', trimmedEmail);
        }

        return from(progressQuery).pipe(
            map(res => {
                if (res.error) return { data: null, error: res.error };
                return {
                    data: {
                        progress: 0,
                        completed_contents: (res.data || []).map((row: { content_id: string }) => row.content_id),
                        certificate_id: undefined
                    },
                    error: null
                };
            }),
            switchMap(result => {
                if (result.error || !result.data) return of(result);
                
                let certQuery = this.supabase
                    .from('course_certificates')
                    .select('id')
                    .eq('course_id', courseId);

                if (trimmedEmail) {
                    certQuery = certQuery.eq('email', trimmedEmail);
                }

                return from(certQuery.maybeSingle()).pipe(
                    map(certRes => {
                        if (certRes.error) {
                            return { data: null, error: certRes.error };
                        }
                        if (certRes.data) {
                            result.data!.certificate_id = certRes.data.id;
                            result.data!.progress = 100;
                        }
                        return result;
                    })
                );
            }),
            catchError(error => {
                this.logger.error(`Failed to get course progress for course: ${courseId}`, error);
                return of({ data: null, error });
            })
        );
    }

    markContentCompleted(contentId: string): Observable<{ data: { progress: number; completed: number; total: number; certificate_id?: string } | null, error: unknown }> {
        return from(this.supabase.rpc('mark_content_completed', { p_content_id: contentId })).pipe(
            map(res => {
                this.supabaseService.clearCacheForTable('course_progress');
                return { data: res.data, error: res.error };
            }),
            catchError(error => {
                this.logger.error(`Failed to mark content completed: ${contentId}`, error);
                return of({ data: null, error });
            })
        );
    }

    getCertificate(certId: string): Observable<{ data: CertificatePublicData | null, error: unknown }> {
        // Sprint 0.7 (T3): consumir la RPC pública del Sprint 0.6 (sin PII y solo
        // status='valid') en lugar de leer directamente course_certificates.
        return from(
            this.supabase.rpc('get_public_certificate_data', { p_cert_id: certId })
        ).pipe(
            map(res => {
                const payload = res.data as Record<string, unknown> | null;
                if (
                    res.error ||
                    !payload ||
                    payload['success'] !== true ||
                    payload['status'] !== 'valid' ||
                    typeof payload['id'] !== 'string'
                ) {
                    return { data: null, error: res.error ?? null };
                }
                return {
                    data: {
                        id: payload['id'],
                        status: 'valid' as const,
                        student_name: typeof payload['student_name'] === 'string' ? payload['student_name'] : '',
                        course_name: typeof payload['course_name'] === 'string' ? payload['course_name'] : '',
                        issued_at: typeof payload['issued_at'] === 'string' ? payload['issued_at'] : ''
                    },
                    error: null
                };
            }),
            catchError(error => {
                this.logger.error(`Failed to get public certificate: ${certId}`, error);
                return of({ data: null, error });
            })
        );
    }
}

export interface CertificatePublicData {
    id: string;
    status: 'valid';
    student_name: string;
    course_name: string;
    issued_at: string;
}
