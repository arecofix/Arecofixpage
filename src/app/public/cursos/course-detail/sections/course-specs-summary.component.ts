import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CourseDetailViewModel } from '../course-detail.viewmodel';

@Component({
  selector: 'app-course-specs-summary',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-specs-summary.component.html',
})
export class CourseSpecsSummaryComponent {
  readonly vm = input.required<CourseDetailViewModel>();
}
