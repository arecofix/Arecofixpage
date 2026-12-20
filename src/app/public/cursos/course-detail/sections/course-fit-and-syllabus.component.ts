import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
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

  /** Cantidad de módulos visibles antes de mostrar el botón “Ver todos”. */
  readonly initialModules = 4;

  /** Controla si se muestran todos los módulos o solo los primeros. */
  readonly showAllModules = signal(false);

  toggleShowAll(): void {
    this.showAllModules.update((value) => !value);
  }
}