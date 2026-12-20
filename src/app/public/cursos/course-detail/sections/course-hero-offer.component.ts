import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ShareButtonComponent } from '@app/shared/components/share-button/share-button.component';
import { CourseDetailViewModel } from '../course-detail.viewmodel';

@Component({
  selector: 'app-course-hero-offer',
  standalone: true,
  imports: [CommonModule, RouterLink, ShareButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-hero-offer.component.html',
})
export class CourseHeroOfferComponent {
  readonly vm = input.required<CourseDetailViewModel>();
  readonly enroll = output<void>();
}
