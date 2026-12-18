import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiMetricTone = 'primary' | 'secondary' | 'info' | 'warning' | 'danger' | 'accent';

/**
 * Standardized KPI / Metric card with high-contrast typographic hierarchy.
 */
@Component({
  selector: 'ui-metric-card',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      [class]="containerClasses()"
      [attr.title]="tooltip() || null"
    >
      <div class="flex items-center gap-4">
        @if (icon()) {
          <div [class]="iconContainerClasses()" aria-hidden="true">
            <i [class]="icon()"></i>
          </div>
        }
        <div class="min-w-0 flex-1">
          <p class="text-[11px] font-bold uppercase tracking-wider text-[var(--ds-text-muted)] truncate">
            {{ label() }}
          </p>
          <div class="flex items-baseline gap-2 mt-1">
            <span class="text-ds-metric text-[var(--ds-text-primary)] truncate">
              {{ value() }}
            </span>
            @if (subValue()) {
              <span class="text-xs font-semibold text-[var(--ds-text-muted)] shrink-0">
                {{ subValue() }}
              </span>
            }
            @if (badgeText()) {
              <span [class]="badgeClasses()">
                {{ badgeText() }}
              </span>
            }
          </div>
          @if (hint()) {
            <p class="text-[11px] font-medium text-[var(--ds-text-muted)] mt-1 truncate">
              {{ hint() }}
            </p>
          }
        </div>
      </div>
    </div>
  `,
})
export class UiMetricCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly subValue = input<string>('');
  readonly hint = input<string>('');
  readonly badgeText = input<string>('');
  readonly icon = input<string>('');
  readonly tone = input<UiMetricTone>('primary');
  readonly highlight = input<boolean>(false);
  readonly tooltip = input<string>('');

  private static readonly ICON_TONE_MAP: Record<UiMetricTone, string> = {
    primary: 'bg-[#4CAA47]/12 text-[#2E6E2B] dark:text-[#61D95B] border-[#4CAA47]/25',
    secondary: 'bg-[#48AB87]/12 text-[#1F5E48] dark:text-[#7CE0BD] border-[#48AB87]/25',
    info: 'bg-[#486EAB]/12 text-[#2D4D80] dark:text-[#96B8EE] border-[#486EAB]/25',
    warning: 'bg-[#AB5448]/12 text-[#8A3B31] dark:text-[#F09A8E] border-[#AB5448]/30',
    danger: 'bg-[#AB4948]/15 text-[#8C3332] dark:text-[#F29695] border-[#AB4948]/35',
    accent: 'bg-[#5648AB]/12 text-[#3F3385] dark:text-[#B4AAFA] border-[#5648AB]/25',
  };

  private static readonly BORDER_HIGHLIGHT_MAP: Record<UiMetricTone, string> = {
    primary: 'border-[#4CAA47]/45',
    secondary: 'border-[#48AB87]/45',
    info: 'border-[#486EAB]/45',
    warning: 'border-[#AB5448]/50',
    danger: 'border-[#AB4948]/60 ring-1 ring-[#AB4948]/20',
    accent: 'border-[#5648AB]/45',
  };

  protected readonly containerClasses = computed(() => {
    const borderClass = this.highlight()
      ? UiMetricCardComponent.BORDER_HIGHLIGHT_MAP[this.tone()]
      : 'border-[var(--ds-border-subtle)]';

    return [
      'bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)] p-4 sm:p-5',
      'border elevation-1 hover:elevation-2 transition-all duration-200',
      borderClass,
    ].join(' ');
  });

  protected readonly iconContainerClasses = computed(() => {
    return [
      'w-12 h-12 rounded-xl flex items-center justify-center text-lg border shrink-0',
      UiMetricCardComponent.ICON_TONE_MAP[this.tone()],
    ].join(' ');
  });

  protected readonly badgeClasses = computed(() => {
    return [
      'text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0',
      UiMetricCardComponent.ICON_TONE_MAP[this.tone()],
    ].join(' ');
  });
}
