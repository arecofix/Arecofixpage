import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PreferencesService } from '@app/shared/services/preferences.service';
import { WawAccessibilityService } from '@app/core/services/waw-accessibility.service';

@Component({
  selector: 'app-mobile-floating-actions',
  standalone: true,
  imports: [],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './mobile-floating-actions.component.html',
  styleUrl: './mobile-floating-actions.component.css',
})
export class MobileFloatingActionsComponent {
  readonly mapUrl = input.required<string>();
  readonly venue = input.required<string>();
  readonly filtersOpen = input(false);

  private readonly preferencesService = inject(PreferencesService);
  private readonly wawService = inject(WawAccessibilityService);
  private readonly sidebarOpen = toSignal(this.preferencesService.sidebarOpen$, {
    initialValue: false,
  });

  /** Se oculta cuando hay otro panel modal o flotante abierto para no competir. */
  readonly hidden = computed(
    () => this.filtersOpen() || this.sidebarOpen() || this.wawService.isWawOpen(),
  );

  openAccessibility(): void {
    this.preferencesService.toggleSidebar();
  }
}
