import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BenefitViewModel, HeroViewModel } from '../academy-catalog.viewmodel';

@Component({
  selector: 'app-home-hero',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './home-hero.component.html',
})
export class HomeHeroComponent {
  readonly hero = input.required<HeroViewModel>();
  readonly benefits = input.required<readonly BenefitViewModel[]>();
}
