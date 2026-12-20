import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CatalogFacets,
  CatalogFilters,
  CategoryFilter,
  DurationFilter,
  LevelFilter,
  ModalityFilter,
  countActiveFilters,
  formatArs,
} from '../academy-catalog.mappers';

export type CourseFiltersVariant = 'sidebar' | 'sheet';

@Component({
  selector: 'app-course-filters',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-filters.component.html',
})
export class CourseFiltersComponent {
  readonly filters = input.required<CatalogFilters>();
  readonly facets = input.required<CatalogFacets>();
  readonly idPrefix = input('catalog');
  readonly variant = input<CourseFiltersVariant>('sidebar');

  readonly filtersChange = output<CatalogFilters>();
  readonly clear = output<void>();

  readonly activeCount = computed(() => countActiveFilters(this.filters()));
  readonly priceCeiling = computed(() => this.facets().priceCeiling);
  readonly categoryTotal = computed(() =>
    this.facets().categories.reduce((sum, category) => sum + category.count, 0),
  );
  readonly priceValue = computed(() => {
    const maxPrice = this.filters().maxPrice;
    return maxPrice === null ? this.priceCeiling() : Math.min(maxPrice, this.priceCeiling());
  });
  readonly priceLabel = computed(() => {
    const maxPrice = this.filters().maxPrice;
    return maxPrice === null ? 'Sin límite' : `Hasta ${formatArs(maxPrice)}`;
  });

  formatPrice(value: number): string {
    return formatArs(value);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
  }

  onSearchInput(value: string): void {
    this.patch({ searchQuery: value ?? '' });
  }

  onCategoryChange(value: string): void {
    this.patch({ category: value as CategoryFilter });
  }

  onModalityChange(value: ModalityFilter): void {
    if (value === this.filters().modality) return;
    this.patch({ modality: value });
  }

  onLevelChange(value: string): void {
    this.patch({ level: value as LevelFilter });
  }

  onDurationChange(value: string): void {
    this.patch({ duration: value as DurationFilter });
  }

  onPriceChange(value: number | string): void {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    this.patch({ maxPrice: numeric >= this.priceCeiling() ? null : numeric });
  }

  onClear(): void {
    this.clear.emit();
  }

  private patch(patch: Partial<CatalogFilters>): void {
    this.filtersChange.emit({ ...this.filters(), ...patch });
  }
}
