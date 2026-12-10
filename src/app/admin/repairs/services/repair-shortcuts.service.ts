import { Injectable, signal } from '@angular/core';

export interface QuickShortcut {
  id: string;
  name: string;
  issue: string;
  report: string;
}

const STORAGE_KEY = 'arecofix_repair_shortcuts';

const DEFAULT_SHORTCUTS: QuickShortcut[] = [
  {
    id: '1',
    name: 'Cambio de Módulo',
    issue: 'Módulo astillado / Táctil dañado / Display sin imagen',
    report:
      'Se procedió al reemplazo completo del módulo (Display + Táctil). Equipo testeado y funcionando correctamente.',
  },
  {
    id: '2',
    name: 'Cambio de Batería',
    issue: 'Batería agotada / Se apaga solo / Inflada',
    report:
      'Se reemplazó la batería por una nueva. Test de consumo y carga correctos.',
  },
  {
    id: '3',
    name: 'Pin de Carga',
    issue: 'No carga / Falso contacto en pin de carga',
    report:
      'Se reemplazó el pin de carga/placa inferior. Carga probada y funcionando en parámetros normales.',
  },
];

@Injectable({ providedIn: 'root' })
export class RepairShortcutsService {
  readonly shortcuts = signal<QuickShortcut[]>([]);

  load(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.shortcuts.set(JSON.parse(stored));
      } else {
        this.shortcuts.set([...DEFAULT_SHORTCUTS]);
        this.save();
      }
    } catch {
      this.shortcuts.set([]);
    }
  }

  save(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.shortcuts()));
  }

  add(name: string, issue: string, report: string): QuickShortcut {
    const newShortcut: QuickShortcut = {
      id: Date.now().toString(),
      name,
      issue,
      report,
    };
    this.shortcuts.update((s) => [...s, newShortcut]);
    this.save();
    return newShortcut;
  }

  update(id: string, issue: string, report: string): void {
    this.shortcuts.update((s) =>
      s.map((shortcut) =>
        shortcut.id === id ? { ...shortcut, issue, report } : shortcut
      )
    );
    this.save();
  }

  remove(id: string): void {
    this.shortcuts.update((s) => s.filter((shortcut) => shortcut.id !== id));
    this.save();
  }

  findById(id: string): QuickShortcut | undefined {
    return this.shortcuts().find((s) => s.id === id);
  }
}
