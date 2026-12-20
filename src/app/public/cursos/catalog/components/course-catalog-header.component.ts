import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogOption, CatalogSortId } from '../academy-catalog.mappers';

@Component({
  selector: 'app-course-catalog-header',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-catalog-header.component.html',
})
export class CourseCatalogHeaderComponent {
  readonly resultsLabel = input.required<string>();
  readonly rangeLabel = input.required<string>();
  readonly activeFilterCount = input(0);
  readonly sort = input.required<CatalogSortId>();
  readonly sortOptions = input.required<readonly CatalogOption<CatalogSortId>[]>();
  readonly filtersOpen = input(false);

  readonly sortChange = output<CatalogSortId>();
  readonly openFilters = output<void>();

  onSortChange(value: string): void {
    const sort = value as CatalogSortId;
    if (sort === this.sort()) return;
    this.sortChange.emit(sort);
  }

  onOpenFilters(): void {
    this.openFilters.emit();
  }
}
