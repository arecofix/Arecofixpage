import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import { HomeContent } from '../public-home.content';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-home-metrics',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section
      class="py-16 bg-white dark:bg-black border-y border-gray-200 dark:border-white/5 text-center transition-colors duration-300"
    >
      <div class="container mx-auto px-4">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-8">
          @for (metric of metrics().items; track metric.label) {
            <div class="p-4">
              <h2
                class="text-3xl lg:text-4xl font-normal font-ethnocentric tracking-wide text-gradient-blue mb-2"
              >
                {{ metric.value }}
              </h2>
              <p
                class="text-gray-700 dark:text-gray-400 font-mono text-xs uppercase tracking-widest"
              >
                {{ metric.label }}
              </p>
            </div>
          }
        </div>
      </div>
    </section>
  `,
})
export class HomeMetricsComponent {
  metrics = input.required<HomeContent['metrics']>();
}
