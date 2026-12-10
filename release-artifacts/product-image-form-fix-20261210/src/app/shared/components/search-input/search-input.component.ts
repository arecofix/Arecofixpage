import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, of, timer } from 'rxjs';
import { distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/**
 * Reusable debounced search input with clear button and optional loading indicator.
 * Designed for admin tables and lists to avoid duplicating debounce/clear logic.
 */
@Component({
  selector: 'app-search-input',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative group w-full">
      <div class="absolute inset-y-0 left-4 flex items-center pointer-events-none">
        @if (loading()) {
          <span class="loading loading-spinner loading-xs text-emerald-500"></span>
        } @else {
          <i class="fas fa-search text-gray-400 group-focus-within:text-emerald-500 transition-colors"></i>
        }
      </div>

      <input
        type="text"
        [ngModel]="internalValue()"
        (ngModelChange)="onInputChange($event)"
        [placeholder]="placeholder()"
        [attr.aria-label]="placeholder()"
        class="w-full pl-11 pr-10 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium text-gray-800 dark:text-gray-200"
      />

      @if (internalValue()) {
        <button
          type="button"
          (click)="clear()"
          aria-label="Limpiar búsqueda"
          class="absolute inset-y-0 right-3 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors px-1"
        >
          <i class="fas fa-times-circle text-sm"></i>
        </button>
      }
    </div>
  `,
})
export class SearchInputComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  readonly value = input<string>('');
  readonly placeholder = input<string>('Buscar...');
  readonly debounceMs = input<number>(350);
  readonly loading = input<boolean>(false);

  readonly searchChange = output<string>();

  readonly internalValue = signal<string>('');

  constructor() {
    effect(() => {
      this.internalValue.set(this.value());
    });

    this.search$
      .pipe(
        switchMap((term) =>
          term === '' ? of('') : timer(this.debounceMs()).pipe(map(() => term)),
        ),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((term) => {
        this.searchChange.emit(term);
      });
  }

  onInputChange(term: string): void {
    this.internalValue.set(term);
    this.search$.next(term);
  }

  clear(): void {
    this.internalValue.set('');
    this.search$.next('');
  }
}
