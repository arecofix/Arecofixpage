import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiCardElevation = 0 | 1 | 2 | 3;
export type UiCardPadding = 'none' | 'sm' | 'md' | 'lg';

/**
 * Unified surface container implementing the 4-level Arecofix elevation system.
 */
@Component({
  selector: 'ui-card',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'cardClasses()',
  },
  template: `<ng-content />`,
})
export class UiCardComponent {
  readonly elevation = input<UiCardElevation>(1);
  readonly padding = input<UiCardPadding>('md');
  readonly interactive = input<boolean>(false);

  private static readonly ELEVATION_MAP: Record<UiCardElevation, string> = {
    0: 'elevation-0',
    1: 'elevation-1',
    2: 'elevation-2',
    3: 'elevation-3',
  };

  private static readonly PADDING_MAP: Record<UiCardPadding, string> = {
    none: 'p-0',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  protected readonly cardClasses = computed(() => {
    const interactiveClasses = this.interactive()
      ? 'hover:border-[#4CAA47]/60 hover:elevation-2 hover:-translate-y-0.5 cursor-pointer'
      : '';

    return [
      'block bg-[var(--ds-surface-card)] rounded-[var(--ds-radius-card)]',
      'border border-[var(--ds-border-subtle)] transition-all duration-200',
      UiCardComponent.ELEVATION_MAP[this.elevation()],
      UiCardComponent.PADDING_MAP[this.padding()],
      interactiveClasses,
    ]
      .filter(Boolean)
      .join(' ');
  });
}
