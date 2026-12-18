import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiBadgeVariant =
  | 'primary'
  | 'secondary'
  | 'info'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'accent';

/**
 * Semantic status/category badge adhering to the Arecofix Design System.
 */
@Component({
  selector: 'ui-badge',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="badgeClasses()">
      @if (dot()) {
        <span
          class="w-1.5 h-1.5 rounded-full bg-current shrink-0"
          [class.animate-pulse]="pulse()"
          aria-hidden="true"
        ></span>
      }
      <ng-content />
    </span>
  `,
})
export class UiBadgeComponent {
  readonly variant = input<UiBadgeVariant>('neutral');
  readonly size = input<'sm' | 'md'>('sm');
  readonly dot = input<boolean>(false);
  readonly pulse = input<boolean>(false);
  readonly prominent = input<boolean>(false);

  private static readonly BASE_CLASSES =
    'inline-flex items-center gap-1.5 font-semibold rounded-full border whitespace-nowrap leading-none';

  private static readonly SIZE_MAP: Record<'sm' | 'md', string> = {
    sm: 'px-2.5 py-1 text-[11px]',
    md: 'px-3 py-1.5 text-xs',
  };

  private static readonly VARIANT_MAP: Record<UiBadgeVariant, string> = {
    primary:
      'bg-[#4CAA47]/15 text-[#2E6E2B] dark:bg-[#4CAA47]/25 dark:text-[#61D95B] border-[#4CAA47]/35',
    secondary:
      'bg-[#48AB87]/15 text-[#1F5E48] dark:bg-[#48AB87]/25 dark:text-[#7CE0BD] border-[#48AB87]/35',
    info:
      'bg-[#486EAB]/15 text-[#2D4D80] dark:bg-[#486EAB]/25 dark:text-[#96B8EE] border-[#486EAB]/35',
    warning:
      'bg-[#AB5448]/15 text-[#8A3B31] dark:bg-[#AB5448]/25 dark:text-[#F09A8E] border-[#AB5448]/40',
    danger:
      'bg-[#AB4948]/15 text-[#8C3332] dark:bg-[#AB4948]/30 dark:text-[#F29695] border-[#AB4948]/45',
    neutral:
      'bg-[var(--ds-surface-subtle)] text-[var(--ds-text-secondary)] border-[var(--ds-border-subtle)]',
    accent:
      'bg-[#5648AB]/15 text-[#3F3385] dark:bg-[#5648AB]/25 dark:text-[#B4AAFA] border-[#5648AB]/35',
  };

  private static readonly PROMINENT_MAP: Partial<Record<UiBadgeVariant, string>> = {
    danger:
      'bg-[#AB4948] text-white border-[#AB4948] shadow-sm ring-2 ring-[#AB4948]/25',
    warning:
      'bg-[#AB5448] text-white border-[#AB5448] shadow-sm',
    primary:
      'bg-[#4CAA47] text-[#183616] border-[#4CAA47] shadow-sm',
  };

  protected readonly badgeClasses = computed(() => {
    const v = this.variant();
    const variantStyle =
      this.prominent() && UiBadgeComponent.PROMINENT_MAP[v]
        ? UiBadgeComponent.PROMINENT_MAP[v]!
        : UiBadgeComponent.VARIANT_MAP[v];

    return [
      UiBadgeComponent.BASE_CLASSES,
      UiBadgeComponent.SIZE_MAP[this.size()],
      variantStyle,
    ].join(' ');
  });
}
