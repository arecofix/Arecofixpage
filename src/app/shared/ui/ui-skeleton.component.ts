import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiSkeletonVariant = 'cards' | 'table' | 'rows';

/**
 * Consistent Design System loading skeleton for cards, tables, and list rows.
 */
@Component({
  selector: 'ui-skeleton',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div [attr.aria-busy]="true" aria-label="Cargando contenido">
      @if (variant() === 'cards') {
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          @for (item of items(); track $index) {
            <div class="bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] border border-[var(--ds-border-subtle)] overflow-hidden elevation-1 animate-pulse">
              <div class="h-36 bg-[#183616]/10 dark:bg-white/8"></div>
              <div class="p-4 space-y-3">
                <div class="h-3 w-28 rounded bg-[#183616]/10 dark:bg-white/10"></div>
                <div class="h-4 w-3/4 rounded bg-[#183616]/12 dark:bg-white/12"></div>
                <div class="pt-2 border-t border-[var(--ds-border-subtle)] flex gap-2">
                  <div class="h-9 flex-1 rounded-lg bg-[#4CAA47]/15"></div>
                  <div class="h-9 w-9 rounded-lg bg-[#183616]/10 dark:bg-white/10"></div>
                  <div class="h-9 w-9 rounded-lg bg-[#183616]/10 dark:bg-white/10"></div>
                </div>
              </div>
            </div>
          }
        </div>
      } @else if (variant() === 'table') {
        <div class="bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] border border-[var(--ds-border-subtle)] overflow-hidden elevation-1">
          <div class="bg-[var(--ds-surface-subtle)] px-4 py-3 border-b border-[var(--ds-border-subtle)] flex gap-4">
            @for (col of cols(); track $index) {
              <div class="h-3 flex-1 rounded bg-[#183616]/12 dark:bg-white/12 animate-pulse"></div>
            }
          </div>
          <div class="divide-y divide-[var(--ds-border-subtle)]">
            @for (item of items(); track $index) {
              <div class="px-4 py-4 flex items-center gap-4 animate-pulse">
                <div class="flex-1 space-y-2">
                  <div class="h-3.5 w-40 rounded bg-[#183616]/12 dark:bg-white/12"></div>
                  <div class="h-2.5 w-56 rounded bg-[#183616]/8 dark:bg-white/8"></div>
                </div>
                @for (col of cols().slice(1); track $index) {
                  <div class="h-3.5 flex-1 rounded bg-[#183616]/10 dark:bg-white/10 hidden sm:block"></div>
                }
              </div>
            }
          </div>
        </div>
      } @else {
        <div class="space-y-3">
          @for (item of items(); track $index) {
            <div class="bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] border border-[var(--ds-border-subtle)] p-4 flex items-center gap-4 animate-pulse">
              <div class="w-12 h-12 rounded-xl bg-[#4CAA47]/12 shrink-0"></div>
              <div class="flex-1 space-y-2">
                <div class="h-3.5 w-1/3 rounded bg-[#183616]/12 dark:bg-white/12"></div>
                <div class="h-3 w-1/2 rounded bg-[#183616]/8 dark:bg-white/8"></div>
              </div>
              <div class="h-8 w-24 rounded-lg bg-[#183616]/10 dark:bg-white/10"></div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class UiSkeletonComponent {
  readonly variant = input<UiSkeletonVariant>('table');
  readonly count = input<number>(4);
  readonly columns = input<number>(5);

  protected readonly items = computed(() => Array.from({ length: Math.max(1, this.count()) }));
  protected readonly cols = computed(() => Array.from({ length: Math.max(2, this.columns()) }));
}
