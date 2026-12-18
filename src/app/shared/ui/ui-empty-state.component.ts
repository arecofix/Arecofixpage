import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiButtonComponent } from './ui-button.component';

/**
 * Standardized Empty State component following the Arecofix Design System.
 * Renders a brand-tinted icon illustration, clear title, description, and optional primary CTA.
 */
@Component({
  selector: 'ui-empty-state',
  standalone: true,
  imports: [CommonModule, UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] border border-dashed border-[var(--ds-border-strong)] p-8 sm:p-12 text-center flex flex-col items-center justify-center elevation-0"
      role="status"
    >
      <div
        class="w-16 h-16 rounded-2xl bg-[#4CAA47]/12 border border-[#4CAA47]/25 flex items-center justify-center text-[#2E6E2B] dark:text-[#61D95B] text-2xl mb-4"
        aria-hidden="true"
      >
        <i [class]="icon()"></i>
      </div>

      <h3 class="text-ds-h3 text-[var(--ds-text-primary)] mb-1.5">
        {{ title() }}
      </h3>

      @if (description()) {
        <p class="text-ds-body text-[var(--ds-text-muted)] max-w-md mx-auto mb-6">
          {{ description() }}
        </p>
      }

      <div class="flex flex-wrap items-center justify-center gap-2.5">
        @if (actionLabel()) {
          <button
            type="button"
            ui-button
            variant="primary"
            size="sm"
            (click)="actionClick.emit()"
          >
            @if (actionIcon()) {
              <i [class]="actionIcon()" aria-hidden="true"></i>
            }
            <span>{{ actionLabel() }}</span>
          </button>
        }
        <ng-content select="[empty-actions]" />
      </div>
    </div>
  `,
})
export class UiEmptyStateComponent {
  readonly icon = input<string>('fas fa-inbox');
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly actionLabel = input<string>('');
  readonly actionIcon = input<string>('');

  readonly actionClick = output<void>();
}
