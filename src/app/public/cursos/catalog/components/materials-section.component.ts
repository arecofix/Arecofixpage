import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CatalogMaterial } from '../academy-catalog.mappers';

@Component({
  selector: 'app-materials-section',
  standalone: true,
  imports: [RouterModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './materials-section.component.html',
})
export class MaterialsSectionComponent {
  readonly materials = input.required<readonly CatalogMaterial[]>();

  private readonly failedImageIds = signal<readonly string[]>([]);

  /** Solo se renderizan productos con imagen real y que cargaron correctamente. */
  readonly visibleMaterials = computed(() => {
    const failed = this.failedImageIds();
    return this.materials().filter((material) => !failed.includes(material.id));
  });

  onImageError(id: string): void {
    this.failedImageIds.update((ids) => (ids.includes(id) ? ids : [...ids, id]));
  }
}
