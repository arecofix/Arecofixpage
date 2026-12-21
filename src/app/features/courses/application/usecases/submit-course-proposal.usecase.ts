import { Injectable, inject } from '@angular/core';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { Course } from '../../domain/entities/course.entity';
import { AuthService } from '@app/core/services/auth.service';
import { LoggerService } from '@app/core/services/logger.service';

@Injectable({
  providedIn: 'root',
})
export class SubmitCourseProposalUseCase {
  private courseRepository = inject(CourseRepository);
  private authService = inject(AuthService);
  private logger = inject(LoggerService);

  async execute(
    courseData: Partial<Course>,
  ): Promise<{ success: boolean; data?: Course; error?: unknown }> {
    try {
      const user = this.authService.getCurrentProfile();
      if (!user) {
        throw new Error('User not authenticated');
      }

      if (!courseData.title || !courseData.description) {
        throw new Error('Missing required fields: title, description');
      }

      // A proposal is created unpublished; admins publish it by setting
      // is_active = true. There is no separate status column in the DB.
      const newCourse: Partial<Course> = {
        ...courseData,
        author_id: user.id,
        is_active: false,
      };

      const created = await this.courseRepository.create(newCourse);
      return { success: true, data: created };
    } catch (error) {
      this.logger.error('Error submitting course proposal', error);
      return { success: false, error };
    }
  }
}
