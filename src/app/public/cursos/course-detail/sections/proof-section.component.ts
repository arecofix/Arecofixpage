import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CourseDetailViewModel, ReviewSubmission } from '../course-detail.viewmodel';

interface GraduatePhoto {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
}

@Component({
  selector: 'app-proof-section',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './proof-section.component.html',
})
export class ProofSectionComponent {
  readonly vm = input.required<CourseDetailViewModel>();
  readonly reviewSubmitted = output<ReviewSubmission>();

  readonly stars: readonly number[] = [1, 2, 3, 4, 5];

  readonly ratingOptions: ReadonlyArray<{ value: number; label: string }> = [
    { value: 5, label: '5 · Excelente' },
    { value: 4, label: '4 · Muy bueno' },
    { value: 3, label: '3 · Bueno' },
    { value: 2, label: '2 · Regular' },
    { value: 1, label: '1 · Para mejorar' },
  ];

  /**
   * Fotos reales de egresados y cierres de cursada.
   * Se muestran debajo del formulario de reseñas como refuerzo de prueba social.
   * Ratio 4:3 sugerido en cada archivo. WebP < 80 KB para performance.
   */
  readonly graduatesPhotos: readonly GraduatePhoto[] = [
    {
      src: 'assets/img/cursos/academy/eddis_educativa.jpeg',
      alt: 'Institutos que Confian en nuestra formacion',
      caption: 'Formacion de Tecnicos para institutos educativos',
    },
    {
      src: 'assets/img/cursos/academy/cursos.jpeg',
      alt: 'Egresados del curso de reparación de celulares junto al docente en el taller',
      caption: 'Practicas en Electronica',
    },
    {
      src: 'assets/img/cursos/academy/profe_de_reparacion-de-celulares.jpeg',
      alt: 'Grupo de alumnos que completaron su formación en Arecofix Academy',
      caption: 'Grupo completo',
    },
  ];

  newCommentText = '';
  newCommentRating = 5;
  submitted = false;

  submitReview(): void {
    const text = this.newCommentText.trim();
    if (!text) return;
    const rating = Math.min(5, Math.max(1, Number(this.newCommentRating) || 5));
    this.reviewSubmitted.emit({ text, rating });
    this.newCommentText = '';
    this.newCommentRating = 5;
    this.submitted = true;
  }
}