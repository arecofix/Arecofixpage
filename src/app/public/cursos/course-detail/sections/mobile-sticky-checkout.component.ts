import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CourseDetailViewModel } from '../course-detail.viewmodel';

@Component({
  selector: 'app-mobile-sticky-checkout',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './mobile-sticky-checkout.component.html',
  styleUrl: './mobile-sticky-checkout.component.css',
})
export class MobileStickyCheckoutComponent {
  readonly vm = input.required<CourseDetailViewModel>();
  readonly visible = input.required<boolean>();
  readonly enroll = output<void>();
}
