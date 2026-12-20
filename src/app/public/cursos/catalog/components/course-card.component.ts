import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CatalogCourse, FALLBACK_COURSE_IMAGE } from '../academy-catalog.mappers';

@Component({
  selector: 'app-course-card',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-card.component.html',
})
export class CourseCardComponent {
  readonly course = input.required<CatalogCourse>();
  readonly priority = input(false);

  private readonly imageFailed = signal(false);

  readonly imageSrc = computed(() => {
    const course = this.course();
    if (this.imageFailed() || !course.imageUrl) return FALLBACK_COURSE_IMAGE;
    return course.imageUrl;
  });

  readonly modalityIcon = computed(() => {
    switch (this.course().modality) {
      case 'online':
        return 'fa-laptop';
      case 'hibrido':
        return 'fa-shuffle';
      case 'presencial':
      default:
        return 'fa-location-dot';
    }
  });

  onImageError(): void {
    this.imageFailed.set(true);
  }
}
