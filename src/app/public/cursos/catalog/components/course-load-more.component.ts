import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-course-load-more',
  standalone: true,
  imports: [],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './course-load-more.component.html',
})
export class CourseLoadMoreComponent {
  readonly visible = input.required<number>();
  readonly total = input.required<number>();
  readonly hasMore = input.required<boolean>();
  readonly remaining = input.required<number>();

  readonly loadMore = output<void>();

  readonly progressPercent = computed(() => {
    const total = this.total();
    if (total <= 0) return 100;
    const percent = Math.round((this.visible() / total) * 100);
    return Math.max(0, Math.min(100, percent));
  });

  onLoadMore(): void {
    if (!this.hasMore()) return;
    this.loadMore.emit();
  }
}
