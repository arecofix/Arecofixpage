import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CourseDetailViewModel, ReviewSubmission } from '../course-detail.viewmodel';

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

  readonly stars = [1, 2, 3, 4, 5];
  readonly ratingOptions: ReadonlyArray<{ value: number; label: string }> = [
    { value: 5, label: '5 · Excelente' },
    { value: 4, label: '4 · Muy bueno' },
    { value: 3, label: '3 · Bueno' },
    { value: 2, label: '2 · Regular' },
    { value: 1, label: '1 · Para mejorar' },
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
