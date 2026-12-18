import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EffectiveEnrollmentStatus } from '@app/features/courses/domain/entities/course.entity';
import { UiBadgeComponent, UiBadgeVariant } from '@app/shared/ui';

interface StatusPresentation {
  label: string;
  variant: UiBadgeVariant;
  dot: boolean;
  pulse: boolean;
  prominent: boolean;
}

const MS_PER_DAY = 86_400_000;
const GRACE_PERIOD_DAYS = 7;

/**
 * Domain status badge for student enrollments & payment plans.
 * Gives highest visual priority to urgent states (suspended, grace_period).
 */
@Component({
  selector: 'app-academy-enrollment-status-badge',
  standalone: true,
  imports: [CommonModule, UiBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-badge
      [variant]="presentation().variant"
      [dot]="presentation().dot"
      [pulse]="presentation().pulse"
      [prominent]="presentation().prominent"
    >
      {{ presentation().label }}
    </ui-badge>
  `,
})
export class AcademyEnrollmentStatusBadgeComponent {
  readonly status = input.required<EffectiveEnrollmentStatus | string>();
  readonly dueDate = input<string | null | undefined>(null);

  protected readonly presentation = computed<StatusPresentation>(() => {
    const s = this.status();
    const due = this.dueDate();

    switch (s) {
      case 'suspended':
        return {
          label: 'Suspendido',
          variant: 'danger',
          dot: true,
          pulse: true,
          prominent: true,
        };
      case 'grace_period': {
        let label = 'En gracia';
        if (due) {
          const daysLeft = Math.max(
            0,
            Math.ceil((new Date(due).getTime() + GRACE_PERIOD_DAYS * MS_PER_DAY - Date.now()) / MS_PER_DAY)
          );
          label = `En gracia (${daysLeft}d)`;
        }
        return {
          label,
          variant: 'warning',
          dot: true,
          pulse: false,
          prominent: true,
        };
      }
      case 'active':
        return {
          label: 'Al día',
          variant: 'primary',
          dot: true,
          pulse: false,
          prominent: false,
        };
      case 'scholarship':
        return {
          label: 'Becado',
          variant: 'secondary',
          dot: false,
          pulse: false,
          prominent: false,
        };
      case 'completed':
        return {
          label: 'Completado',
          variant: 'info',
          dot: false,
          pulse: false,
          prominent: false,
        };
      case 'cancelled':
        return {
          label: 'Cancelado',
          variant: 'neutral',
          dot: false,
          pulse: false,
          prominent: false,
        };
      case 'pending_payment':
      default:
        return {
          label: 'Pendiente de pago',
          variant: 'warning',
          dot: false,
          pulse: false,
          prominent: false,
        };
    }
  });
}
