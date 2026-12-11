import { Component, ChangeDetectionStrategy, inject, HostListener, ViewChild, ElementRef, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { PreferencesService } from '../../services/preferences.service';
import { WawAccessibilityService } from '@app/core/services/waw-accessibility.service';
import { WawFeatureKey } from '@app/core/constants/waw.constants';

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

  constructor() {
    // EFECTO 1: Manejo del DOM (Aplicar la clase dark al <html>)
    effect(() => {
      const currentTheme = this.theme();
      if (typeof document !== 'undefined') {
        // Si el tema es 'dark' o contiene 'dark', aplicamos la clase
        if (currentTheme === 'dark' || currentTheme?.includes('dark')) {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
    });

    // EFECTO 2: Manejo del scroll del body y foco al abrir/cerrar
    effect(() => {
      const isOpen = this.sidebarOpen();
      if (typeof document !== 'undefined') {
        if (isOpen) {
          document.body.style.overflow = 'hidden';
          setTimeout(() => this.closeBtn?.nativeElement.focus(), 100);
        } else {
          document.body.style.overflow = '';
        }
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.sidebarOpen()) {
      this.preferencesService.closeSidebar();
    }
  }

  // LÓGICA DE CAMBIO DE TEMA
  public toggleTheme(): void {
    const currentTheme = this.theme();
    // Determinamos si estamos en oscuro (por si el tema actual es un gradiente oscuro)
    const isDark = currentTheme === 'dark' || currentTheme?.includes('dark') || document.documentElement.classList.contains('dark');

    const newTheme = isDark ? 'light' : 'dark';

    // 1. Intentamos cambiar el estado en el servicio
    this.preferencesService.setTheme(newTheme);

    // 2. Fallback de seguridad: si el servicio falla en actualizar el DOM,
    // lo forzamos manualmente aquí.
    if (typeof document !== 'undefined') {
      if (newTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }

  // ... (El resto de tus métodos openFullWawPanel, toggleDyslexia, etc. quedan igual)

  async openFullWawPanel(event?: Event): Promise<void> {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    this.preferencesService.closeSidebar();
    await this.wawService.openFullWawPanel(undefined, event);
  }
  async toggleDyslexia(event?: Event): Promise<void> { await this.wawService.toggleDyslexia(event); }
  async toggleReadingLine(event?: Event): Promise<void> { await this.wawService.toggleReadingLine(event); }
  async toggleReadingMask(event?: Event): Promise<void> { await this.wawService.toggleReadingMask(event); }
  async toggleBigCursor(event?: Event): Promise<void> { await this.wawService.toggleBigCursor(event); }
  async toggleScreenReader(event?: Event): Promise<void> { await this.wawService.toggleScreenReader(event); }
  async toggleStopAnimations(event?: Event): Promise<void> { await this.wawService.toggleStopAnimations(event); }

  resetAll(): void {
    this.preferencesService.resetPreferences();
    this.wawService.reset();
  }
}