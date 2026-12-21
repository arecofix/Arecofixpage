import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ShareButtonComponent } from '@app/shared/components/share-button/share-button.component';
import { CourseDetailViewModel } from '../course-detail.viewmodel';

@Component({
  selector: 'app-course-hero-offer',
  standalone: true,
  imports: [CommonModule, RouterLink, ShareButtonComponent],
  // Signals + OnPush: el patrón moderno. "Eager" re-chequea de más.
  changeDetection: ChangeDetectionStrategy.OnPush,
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

  /**
   * Promesa con corrección ortográfica básica.
   * Nota: el regex \barea\b no toca "área" (correcto), solo "area" suelto.
   */
  readonly heroPromise = computed(() => {
    const raw = (this.vm().hero.promise ?? '').trim();
    if (!raw) return '';
    return raw.replace(/\barea\b/gi, 'área').replace(/\s+/g, ' ');
  });

  /**
   * Imagen real de taller/práctica para el bloque above the fold en mobile.
   * TODO: el fallback apunta a un curso específico ("reparacion-de-celulares").
   *       Debería venir de vm.hero.mediaUrl (o similar) y si no hay, no mostrar la figura.
   *       Mientras tanto se conserva el fallback para no romper cursos existentes.
   */
  readonly heroMediaUrl = computed(() => {
    const fromVm = this.vm().hero.backgroundImageUrl?.trim();
    return fromVm || 'assets/img/cursos/academy/curso-reparacion-de-celulares.jpg';
  });

  /**
   * Alt/figcaption específicos por curso si el VM los provee.
   * Antes estaban hardcodeados ("Marcos Paz" mentía en cursos de otras sedes).
   */
  readonly heroMediaAlt = computed(() => {
    const hero = this.vm().hero as unknown as { mediaAlt?: string };
    return hero.mediaAlt?.trim() || `Práctica real en taller · ${this.vm().hero.title}`;
  });

  readonly heroMediaCaption = computed(() => {
    const hero = this.vm().hero as unknown as { mediaCaption?: string };
    return hero.mediaCaption?.trim() || 'Práctica real en taller';
  });

  /** Bullets derivados del VM (location configurable; fallback a Marcos Paz). */
  readonly quickBullets = computed(() => {
    const hero = this.vm().hero as unknown as { location?: string };
    const location = hero.location?.trim() || 'Marcos Paz';
    return [
      { icon: 'fa-location-dot', label: `Presencial en ${location}` },
      { icon: 'fa-screwdriver-wrench', label: 'Práctica real en taller' },
      { icon: 'fa-certificate', label: 'Certificado verificable' },
    ] as const;
  });

  /** Ítems incluidos: estáticos por diseño del producto (no dependen del curso). */
  readonly includedItems = [
    'Certificado digital verificable',
    'Práctica presencial + campus online',
    'Pre-inscripción sin pago online',
  ] as const;
}