import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Course } from '@app/core/services/courses.service';
import { UiBadgeComponent, UiButtonComponent } from '@app/shared/ui';

export type CourseCardDensity = 'comfortable' | 'compact';

/**
 * Domain card for displaying a Course in the Academia admin catalog.
 * Supports both 'comfortable' (grid) and 'compact' (high-density list) layouts
 * with high-contrast image overlays and unified semantic badges.
 */
@Component({
  selector: 'app-academy-course-card',
  standalone: true,
  imports: [CommonModule, RouterLink, UiBadgeComponent, UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (density() === 'compact') {
      <!-- Compact horizontal row card for fast scanning -->
      <article
        class="group bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] border border-[var(--ds-border-subtle)] hover:border-[#4CAA47]/60 elevation-1 hover:elevation-2 transition-all duration-200 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4"
      >
        <div class="relative w-full sm:w-28 h-24 sm:h-20 rounded-xl overflow-hidden bg-[#183616] shrink-0">
          <img
            [src]="imageSrc()"
            [alt]="course().title"
            class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            (error)="onImgError($event)"
          />
          <div class="absolute inset-0 bg-gradient-to-t from-[#183616]/75 to-transparent"></div>
          <span class="absolute bottom-1.5 left-1.5 text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#183616]/90 text-[#61D95B]">
            {{ course().level }}
          </span>
        </div>

        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2 mb-1">
            @if (course().status === 'PENDING') {
              <ui-badge variant="warning" [dot]="true" [prominent]="true">Pendiente</ui-badge>
            } @else if (course().is_active) {
              <ui-badge variant="primary" [dot]="true" [pulse]="true">Público</ui-badge>
            } @else {
              <ui-badge variant="neutral">Borrador</ui-badge>
            }
            <span class="text-xs font-mono text-[var(--ds-text-muted)] truncate">/{{ course().slug }}</span>
          </div>

          <h4 class="text-ds-h3 text-[var(--ds-text-primary)] truncate" [title]="course().title">
            {{ course().title }}
          </h4>
        </div>

        <div class="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--ds-border-subtle)]">
          <div class="text-left sm:text-right">
            @if (course().sale_price) {
              <div class="text-[11px] line-through text-[var(--ds-text-muted)] font-mono">
                {{ course().price | currency: 'ARS' : 'symbol' : '1.0-0' }}
              </div>
              <div class="text-sm font-bold text-[#2E6E2B] dark:text-[#61D95B] font-mono">
                {{ course().sale_price | currency: 'ARS' : 'symbol' : '1.0-0' }}
              </div>
            } @else {
              <div class="text-sm font-bold text-[var(--ds-text-primary)] font-mono">
                {{ course().price | currency: 'ARS' : 'symbol' : '1.0-0' }}
              </div>
            }
          </div>

          <div class="flex items-center gap-1.5">
            @if (course().status === 'PENDING') {
              <button ui-button variant="primary" size="xs" (click)="approve.emit(course())" title="Aprobar curso">
                <i class="fas fa-check" aria-hidden="true"></i>
                <span class="sr-only sm:not-sr-only">Aprobar</span>
              </button>
              <button ui-button variant="danger" size="xs" (click)="reject.emit(course())" title="Rechazar curso">
                <i class="fas fa-times" aria-hidden="true"></i>
              </button>
              <a ui-button variant="soft" size="xs" [routerLink]="['/admin/courses', course().id, 'materials']">
                <i class="fas fa-folder-open" aria-hidden="true"></i> Revisar
              </a>
            } @else {
              <a ui-button variant="soft" size="xs" [routerLink]="['/admin/courses', course().id, 'materials']">
                <i class="fas fa-folder-open" aria-hidden="true"></i> Materiales
              </a>
              <a ui-button variant="outline" size="xs" [routerLink]="['/admin/courses', course().id]" title="Editar curso" aria-label="Editar curso">
                <i class="fas fa-pen" aria-hidden="true"></i>
              </a>
              <a ui-button variant="ghost" size="xs" [routerLink]="['/academy', course().slug]" target="_blank" title="Ver Aula" aria-label="Ver Aula">
                <i class="fas fa-external-link-alt" aria-hidden="true"></i>
              </a>
            }
          </div>
        </div>
      </article>
    } @else {
      <!-- Comfortable grid card (compact height, crisp contrast) -->
      <article
        class="group bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] overflow-hidden elevation-1 hover:elevation-2 border border-[var(--ds-border-subtle)] hover:border-[#4CAA47]/60 transition-all duration-200 flex flex-col h-full"
      >
        <!-- Image Banner with high-contrast #183616 scrim -->
        <div class="relative h-36 overflow-hidden bg-[#183616]">
          <img
            [src]="imageSrc()"
            [alt]="course().title"
            class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            (error)="onImgError($event)"
          />
          <div
            class="absolute inset-0 bg-gradient-to-t from-[#183616]/95 via-[#183616]/50 to-[#183616]/15 z-10"
          ></div>

          <!-- Top Bar: Status + Price -->
          <div class="absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-2">
            <div>
              @if (course().status === 'PENDING') {
                <ui-badge variant="warning" [dot]="true" [prominent]="true">Pendiente</ui-badge>
              } @else if (course().is_active) {
                <ui-badge variant="primary" [dot]="true" [pulse]="true" [prominent]="true">Público</ui-badge>
              } @else {
                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#183616]/90 text-[#BDC0C1] border border-white/15 backdrop-blur-xs">
                  <i class="fas fa-eye-slash text-[10px]" aria-hidden="true"></i> Borrador
                </span>
              }
            </div>

            <div class="bg-[#183616]/90 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-white/15 text-right">
              @if (course().sale_price) {
                <div class="text-[10px] line-through text-[#BDC0C1] font-mono leading-none">
                  {{ course().price | currency: 'ARS' : 'symbol' : '1.0-0' }}
                </div>
                <div class="text-xs font-bold text-[#61D95B] font-mono leading-tight mt-0.5">
                  {{ course().sale_price | currency: 'ARS' : 'symbol' : '1.0-0' }}
                </div>
              } @else {
                <div class="text-xs font-bold text-white font-mono leading-tight">
                  {{ course().price | currency: 'ARS' : 'symbol' : '1.0-0' }}
                </div>
              }
            </div>
          </div>

          <!-- Bottom Overlay: Level + Title -->
          <div class="absolute bottom-3 left-3 right-3 z-20">
            <span class="inline-block text-[10px] uppercase tracking-wider font-bold text-[#61D95B] bg-[#183616]/85 px-2 py-0.5 rounded mb-1">
              {{ course().level }}
            </span>
            <h4
              class="text-base font-bold text-white leading-snug line-clamp-2 drop-shadow-xs"
              [title]="course().title"
            >
              {{ course().title }}
            </h4>
          </div>
        </div>

        <!-- Card Body & Actions -->
        <div class="p-4 flex-1 flex flex-col justify-between gap-3">
          <div class="flex items-center gap-2 text-xs text-[var(--ds-text-muted)]">
            <span class="inline-flex items-center gap-1.5 bg-[var(--ds-surface-subtle)] px-2.5 py-1 rounded-md font-mono truncate max-w-full">
              <i class="fas fa-link text-[10px] text-[#4CAA47]" aria-hidden="true"></i>
              <span class="truncate">{{ course().slug }}</span>
            </span>
          </div>

          <div class="flex items-center gap-2 pt-2 border-t border-[var(--ds-border-subtle)]">
            @if (course().status === 'PENDING') {
              <button
                ui-button
                variant="primary"
                size="sm"
                (click)="approve.emit(course())"
                title="Aprobar propuesta"
              >
                <i class="fas fa-check" aria-hidden="true"></i>
              </button>
              <button
                ui-button
                variant="danger"
                size="sm"
                (click)="reject.emit(course())"
                title="Rechazar propuesta"
              >
                <i class="fas fa-times" aria-hidden="true"></i>
              </button>
              <a
                ui-button
                variant="soft"
                size="sm"
                class="flex-1"
                [routerLink]="['/admin/courses', course().id, 'materials']"
              >
                <i class="fas fa-folder-open" aria-hidden="true"></i> Revisar
              </a>
            } @else {
              <a
                ui-button
                variant="soft"
                size="sm"
                class="flex-1"
                [routerLink]="['/admin/courses', course().id, 'materials']"
              >
                <i class="fas fa-folder-open" aria-hidden="true"></i> Materiales
              </a>
              <a
                ui-button
                variant="outline"
                size="sm"
                [routerLink]="['/admin/courses', course().id]"
                title="Editar curso"
                aria-label="Editar curso"
              >
                <i class="fas fa-pen" aria-hidden="true"></i>
              </a>
              <a
                ui-button
                variant="ghost"
                size="sm"
                [routerLink]="['/academy', course().slug]"
                target="_blank"
                title="Ver Aula pública"
                aria-label="Ver Aula pública"
              >
                <i class="fas fa-external-link-alt" aria-hidden="true"></i>
              </a>
            }
          </div>
        </div>
      </article>
    }
  `,
})
export class AcademyCourseCardComponent {
  readonly course = input.required<Course>();
  readonly density = input<CourseCardDensity>('comfortable');
  readonly fallbackImage = input<string>('assets/img/course-placeholder.webp');

  readonly approve = output<Course>();
  readonly reject = output<Course>();

  protected readonly imageSrc = computed(() => {
    const url = this.course().image_url;
    if (!url || url.trim() === '') return this.fallbackImage();
    return url;
  });

  protected onImgError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img && img.src !== this.fallbackImage()) {
      img.src = this.fallbackImage();
    }
  }
}
