import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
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

  /** Modalidad unificada: evita contradicción con "virtual" en el eyebrow original. */
  readonly heroEyebrow = computed(() => {
    const raw = (this.vm().hero.eyebrow ?? '').trim();
    if (!raw || /virtual/i.test(raw)) {
      return 'Formación técnica presencial y campus online';
    }
    return raw;
  });

  /** Promesa corregida ortográficamente y acotada para lectura mobile. */
  readonly heroPromise = computed(() => {
    const raw = (this.vm().hero.promise ?? '').trim();
    if (!raw) return '';
    return raw
      .replace(/\barea\b/gi, 'área')
      .replace(/\s+/g, ' ');
  });

  /** Imagen real de taller/práctica para el bloque visible above the fold en mobile. */
  readonly heroMediaUrl = computed(() => {
    const fromVm = this.vm().hero.backgroundImageUrl?.trim();
    return fromVm || 'assets/img/cursos/academy/curso-reparacion-de-celulares.jpg';
  });

  readonly quickBullets = [
    { icon: 'fa-location-dot', label: 'Presencial en Marcos Paz' },
    { icon: 'fa-screwdriver-wrench', label: 'Práctica real en taller' },
    { icon: 'fa-certificate', label: 'Certificado verificable' },
  ] as const;

  readonly includedItems = [
    'Certificado digital verificable',
    'Práctica presencial + campus online',
    'Pre-inscripción sin pago online',
  ] as const;
}