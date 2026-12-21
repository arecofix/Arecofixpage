import { Injectable, inject } from '@angular/core';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { Course } from '../../domain/entities/course.entity';
import { LoggerService } from '@app/core/services/logger.service';

export type CourseProposalDecision = 'APPROVED' | 'REJECTED';

@Injectable({
  providedIn: 'root',
})
export class ReviewCourseProposalUseCase {
  private courseRepository = inject(CourseRepository);
  private logger = inject(LoggerService);

  async execute(
    courseId: string,
    decision: CourseProposalDecision,
  ): Promise<{ success: boolean; data?: Course; error?: unknown }> {
    try {
      if (!courseId) {
        throw new Error('Course ID is required');
      }

      // Public visibility is driven solely by is_active (the DB has no
      // `status` / `admin_feedback` columns for courses).
      const updated = await this.courseRepository.update(courseId, {
        is_active: decision === 'APPROVED',
      });

      return { success: true, data: updated };
    } catch (error) {
      this.logger.error(`Error reviewing course proposal: ${courseId}`, error);
      return { success: false, error };
    }
  }
}
