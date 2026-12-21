import { Course, CourseModule, StudentEnrollment, CourseInstructor, CourseModuleContent } from '../entities/course.entity';

export interface CourseQueryOptions {
    /** When true, includes inactive courses/drafts (admin management screens). */
    includeInactive?: boolean;
}

export abstract class CourseRepository {
    abstract getAll(options?: CourseQueryOptions): Promise<Course[]>;
    abstract getBySlug(slug: string): Promise<Course | null>;
    abstract getById(id: string): Promise<Course | null>;
    abstract create(course: Partial<Course>): Promise<Course>;
    abstract update(id: string, course: Partial<Course>): Promise<Course>;
    abstract delete(id: string): Promise<void>;
    
    // Modules
    abstract getModules(courseId: string): Promise<CourseModule[]>;
    abstract saveModules(courseId: string, modules: Partial<CourseModule>[], tenantId?: string): Promise<CourseModule[]>;
    
    // Enrollments
    abstract enrollStudent(enrollment: StudentEnrollment): Promise<StudentEnrollment>;
    abstract getEnrollments(): Promise<StudentEnrollment[]>;

    // Instructors
    abstract assignInstructors(courseId: string, instructorIds: string[], tenantId?: string): Promise<void>;
    abstract getCourseInstructors(courseId: string): Promise<CourseInstructor[]>;

    // Module Contents
    abstract getModuleContents(moduleId: string): Promise<CourseModuleContent[]>;
    abstract saveModuleContents(moduleId: string, contents: Partial<CourseModuleContent>[], tenantId?: string): Promise<CourseModuleContent[]>;
}
