import {
  Component,
  ChangeDetectionStrategy,
  computed,
  inject,
  HostListener,
  ViewChild,
  ElementRef,
  effect,
  input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { PreferencesService } from '../../services/preferences.service';
import { WawAccessibilityService } from '@app/core/services/waw-accessibility.service';
import {
  isCurrentlyDark,
  prefersReducedMotion,
  withCircularReveal,
} from '@app/core/utils/theme-transition.util';

@Component({
  selector: 'app-accessibility-sidebar',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accessibility-sidebar.html',
})
export class AccessibilitySidebarComponent {
  public preferencesService = inject(PreferencesService);
  public wawService = inject(WawAccessibilityService);

  /** Controls whether the fixed floating trigger button is rendered (disabled in admin where header trigger is used). */
  readonly showFloatingTrigger = input<boolean>(true);

  @ViewChild('closeBtn') closeBtn?: ElementRef<HTMLButtonElement>;

  // Señales reactivas
  public sidebarOpen = toSignal(this.preferencesService.sidebarOpen$, { initialValue: false });
  public language = toSignal(this.preferencesService.language$, { initialValue: 'es' });
  public theme = toSignal(this.preferencesService.theme$, { initialValue: 'light' });
  public fontSize = toSignal(this.preferencesService.fontSize$, { initialValue: 16 });
  public highContrast = toSignal(this.preferencesService.highContrast$, { initialValue: false });

  get backgroundOptions() {
    return this.preferencesService.backgroundOptions;
  }

  /**
   * Estado "oscuro" reactivo para la UI del switch.
   * Resuelve los IDs reales de tu servicio:
   *   - 'gradient-5' => oscuro (via isDark del backgroundOptions)
   *   - 'light'      => claro
   *   - 'system'     => depende de prefers-color-scheme
   *
   * Reemplaza a `theme() === 'dark'` en el template, que estaba roto
   * porque tu ID de oscuro es 'gradient-5'.
   */
  public isDark = computed<boolean>(() => {
    const t = this.theme();
    if (!t) return false;

    if (t === 'system') {
      return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      );
    }

    const opt = this.backgroundOptions.find(o => o.id === t);
    return opt?.isDark ?? false;
  });

  constructor() {
    // NOTA: ya NO aplicamos el tema al DOM desde aquí.
    // Tu PreferencesService.applyTheme() lo hace en setTheme() y en
    // loadPreferences(). Duplicarlo causaba el bug de quitar la clase
    // `dark` cuando el ID era 'gradient-5'.

    // EFECTO: bloqueo de scroll + foco al abrir/cerrar
    effect(() => {
      const isOpen = this.sidebarOpen();
      if (typeof document === 'undefined') return;

      if (isOpen) {
        document.body.style.overflow = 'hidden';
        setTimeout(() => this.closeBtn?.nativeElement.focus(), 100);
      } else {
        document.body.style.overflow = '';
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.sidebarOpen()) {
      this.preferencesService.closeSidebar();
    }
  }

  // ============================================================
  //  TOGGLE CON CIRCULAR REVEAL
  // ============================================================
  public toggleTheme(event?: MouseEvent): void {
    // Detectamos el estado REAL desde el DOM (incluye 'system' resuelto por SO).
    const goingToDark = !isCurrentlyDark();

    // Elegimos el ID del theme destino a partir de backgroundOptions,
    // para no hardcodear 'gradient-5' / 'light'.
    const newThemeId = goingToDark
      ? (this.backgroundOptions.find(o => o.isDark)?.id ?? 'gradient-5')
      : (this.backgroundOptions.find(o => !o.isDark && o.id !== 'system')?.id ?? 'light');

    /**
     * `apply` corre DENTRO de startViewTransition.
     * setTheme() actualiza BehaviorSubject + localStorage + DOM
     * de forma SÍNCRONA, así que el navegador captura el nuevo snapshot
     * con la clase `dark` ya aplicada.
     */
    const apply = (): void => {
      this.preferencesService.setTheme(newThemeId);

      // Duración distinta según dirección (feel diferente)
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty(
          '--reveal-duration',
          goingToDark ? '650ms' : '500ms',
        );
      }
    };

    const hasViewTransition =
      typeof document !== 'undefined' &&
      typeof (document as any).startViewTransition === 'function';

    if (event && hasViewTransition && !prefersReducedMotion()) {
      withCircularReveal(event.clientX, event.clientY, apply);
    } else {
      apply();
    }
  }

  // ============================================================
  //  Resto de métodos (sin cambios)
  // ============================================================
  async openFullWawPanel(event?: Event): Promise<void> {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.preferencesService.closeSidebar();
    await this.wawService.openFullWawPanel(undefined, event);
  }

  async toggleDyslexia(event?: Event): Promise<void> {
    await this.wawService.toggleDyslexia(event);
  }

  async toggleReadingLine(event?: Event): Promise<void> {
    await this.wawService.toggleReadingLine(event);
  }

  async toggleReadingMask(event?: Event): Promise<void> {
    await this.wawService.toggleReadingMask(event);
  }

  async toggleBigCursor(event?: Event): Promise<void> {
    await this.wawService.toggleBigCursor(event);
  }

  async toggleScreenReader(event?: Event): Promise<void> {
    await this.wawService.toggleScreenReader(event);
  }

  async toggleStopAnimations(event?: Event): Promise<void> {
    await this.wawService.toggleStopAnimations(event);
  }

  resetAll(): void {
    this.preferencesService.resetPreferences();
    this.wawService.reset();
  }
}