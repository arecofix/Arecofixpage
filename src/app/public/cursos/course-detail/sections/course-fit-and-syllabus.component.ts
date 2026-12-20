import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CourseDetailViewModel } from '../course-detail.viewmodel';

@Component({
  selector: 'app-course-fit-and-syllabus',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-fit-and-syllabus.component.html',
})
export class CourseFitAndSyllabusComponent {
  readonly vm = input.required<CourseDetailViewModel>();
}
