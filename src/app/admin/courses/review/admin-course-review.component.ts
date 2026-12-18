import {
  Component,
  OnInit,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CourseRepository } from '@app/features/courses/domain/repositories/course.repository';
import { Course } from '@app/features/courses/domain/entities/course.entity';
import { ReviewCourseProposalUseCase } from '@app/features/courses/application/usecases/review-course-proposal.usecase';
import { UiButtonComponent, UiCardComponent } from '@app/shared/ui';

@Component({
  selector: 'app-admin-course-review',
  standalone: true,
  imports: [CommonModule, FormsModule, UiButtonComponent, UiCardComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <header class="relative pl-4 pb-4 border-b border-[var(--ds-border-subtle)]">
        <div class="absolute left-0 top-0.5 bottom-4 w-1 rounded-full bg-[#4CAA47]" aria-hidden="true"></div>
        <h1 class="text-ds-h1 text-[var(--ds-text-primary)]">Revisión de Propuestas de Cursos</h1>
        <p class="text-ds-body text-[var(--ds-text-secondary)] mt-1">
          Evalúa propuestas enviadas por instructores antes de su publicación oficial.
        </p>
      </header>

      @if (loading()) {
        <div class="flex justify-center py-12">
          <span class="w-8 h-8 border-4 border-[#4CAA47]/25 border-t-[#4CAA47] rounded-full animate-spin"></span>
        </div>
      } @else if (pendingCourses().length === 0) {
        <ui-card [elevation]="1" padding="lg" class="text-center py-12">
          <i class="fas fa-check-circle text-3xl text-[#4CAA47] mb-3" aria-hidden="true"></i>
          <p class="text-ds-body font-medium text-[var(--ds-text-secondary)]">
            No hay cursos pendientes de revisión.
          </p>
        </ui-card>
      } @else {
        <div class="grid gap-5">
          @for (course of pendingCourses(); track course.id) {
            <ui-card [elevation]="1" padding="lg">
              <h2 class="text-ds-h2 text-[var(--ds-text-primary)] mb-1">{{ course.title }}</h2>
              <p class="text-xs font-mono text-[var(--ds-text-muted)] mb-4">
                Instructor ID: {{ course.author_id }}
              </p>

              <div class="mb-4 text-ds-body text-[var(--ds-text-secondary)]">
                <strong class="text-[var(--ds-text-primary)] block mb-1">Descripción:</strong>
                <p>{{ course.description }}</p>
              </div>

              @if (course.preview_video_url) {
                <div class="mb-4">
                  <strong class="text-xs uppercase tracking-wider text-[var(--ds-text-muted)] block mb-1">Video de Muestra:</strong>
                  <a
                    [href]="course.preview_video_url"
                    target="_blank"
                    class="text-sm font-semibold text-[#2E6E2B] dark:text-[#61D95B] hover:underline inline-flex items-center gap-1.5"
                  >
                    <i class="fas fa-play-circle" aria-hidden="true"></i> Ver Video
                  </a>
                </div>
              }

              <div class="mt-5 border-t border-[var(--ds-border-subtle)] pt-4 space-y-3">
                <label class="block text-xs font-semibold text-[var(--ds-text-secondary)]">
                  Feedback (opcional o obligatorio si se rechaza):
                </label>
                <textarea
                  [(ngModel)]="feedbacks[course.id]"
                  class="w-full rounded-[var(--ds-radius-control)] border border-[var(--ds-border-subtle)] bg-[var(--ds-surface-card)] text-[var(--ds-text-primary)] p-3 text-sm focus:outline-none focus:border-[#4CAA47] focus:ring-2 focus:ring-[#4CAA47]/20"
                  rows="3"
                ></textarea>

                <div class="flex items-center gap-3">
                  <button
                    type="button"
                    ui-button
                    variant="primary"
                    size="sm"
                    (click)="review(course.id, 'APPROVED')"
                  >
                    <i class="fas fa-check" aria-hidden="true"></i> Aprobar
                  </button>
                  <button
                    type="button"
                    ui-button
                    variant="danger"
                    size="sm"
                    (click)="review(course.id, 'REJECTED')"
                  >
                    <i class="fas fa-times" aria-hidden="true"></i> Rechazar
                  </button>
                </div>
              </div>
            </ui-card>
          }
        </div>
      }
    </div>
  `,
})
export class AdminCourseReviewComponent implements OnInit {
  private courseRepo = inject(CourseRepository);
  private reviewUseCase = inject(ReviewCourseProposalUseCase);

  pendingCourses = signal<Course[]>([]);
  loading = signal(true);

  feedbacks: Record<string, string> = {};

  async ngOnInit() {
    this.loadPending();
  }

  async loadPending() {
    this.loading.set(true);
    try {
      const all = await this.courseRepo.getAll();
      this.pendingCourses.set(all.filter((c) => c.status === 'PENDING'));
    } catch (e) {
      console.error(e);
    } finally {
      this.loading.set(false);
    }
  }

  async review(id: string, status: 'APPROVED' | 'REJECTED') {
    const fb = this.feedbacks[id] || '';
    if (status === 'REJECTED' && !fb) {
      alert('Debes incluir feedback al rechazar.');
      return;
    }

    await this.reviewUseCase.execute(id, status, fb);
    this.loadPending();
  }
}
