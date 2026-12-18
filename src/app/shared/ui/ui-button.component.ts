import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'outline' | 'danger';
export type UiButtonSize = 'xs' | 'sm' | 'md' | 'lg';

/**
 * Reusable brand-compliant button directive/component for native `<button>` and `<a>` elements.
 * Enforces the Arecofix Design System palette (#4CAA47, #61D95B, #48AB87, #183616, #AB4948).
 */
@Component({
  selector: 'button[ui-button], a[ui-button]',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClasses()',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
  template: `
    @if (loading()) {
      <span
        class="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0"
        aria-hidden="true"
      ></span>
    }
    <ng-content />
  `,
})
export class UiButtonComponent {
  readonly variant = input<UiButtonVariant>('primary');
  readonly size = input<UiButtonSize>('md');
  readonly loading = input<boolean>(false);
  readonly fullWidth = input<boolean>(false);

  private static readonly BASE_CLASSES =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[var(--ds-radius-control)] ' +
    'transition-all duration-150 select-none cursor-pointer ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4CAA47] focus-visible:ring-offset-2 ' +
    'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]';

  private static readonly SIZE_MAP: Record<UiButtonSize, string> = {
    xs: 'h-7 px-2.5 text-xs',
    sm: 'h-9 px-3.5 text-xs sm:text-sm',
    md: 'h-10 px-4 text-sm',
    lg: 'h-12 px-5 text-sm sm:text-base',
  };

  private static readonly VARIANT_MAP: Record<UiButtonVariant, string> = {
    primary:
      'bg-[#4CAA47] text-[#0F240E] hover:bg-[#61D95B] hover:text-[#0F240E] shadow-sm hover:shadow-md border border-transparent',
    secondary:
      'bg-[#48AB87] text-[#183616] hover:bg-[#57BD98] shadow-sm border border-transparent',
    soft:
      'bg-[#4CAA47]/12 text-[#2E6E2B] dark:text-[#61D95B] border border-[#4CAA47]/25 ' +
      'hover:bg-[#4CAA47] hover:text-[#183616] hover:border-[#4CAA47]',
    ghost:
      'bg-transparent text-[var(--ds-text-secondary)] hover:bg-[#183616]/8 dark:hover:bg-white/10 ' +
      'hover:text-[var(--ds-text-primary)] border border-transparent',
    outline:
      'bg-[var(--ds-surface-card)] text-[var(--ds-text-primary)] border border-[var(--ds-border-subtle)] ' +
      'hover:border-[#4CAA47] hover:text-[#2E6E2B] dark:hover:text-[#61D95B]',
    danger:
      'bg-[#AB4948] text-white hover:bg-[#933B3A] shadow-sm border border-transparent',
  };

  protected readonly hostClasses = computed(() => {
    const widthClass = this.fullWidth() ? 'w-full' : '';
    return [
      UiButtonComponent.BASE_CLASSES,
      UiButtonComponent.SIZE_MAP[this.size()],
      UiButtonComponent.VARIANT_MAP[this.variant()],
      widthClass,
    ]
      .filter(Boolean)
      .join(' ');
  });
}
