import {
  Component,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';
import { ServiceDto } from '@app/features/services/domain/dtos/service.dto';
import { normalizeIconClass } from '@app/features/services/domain/utils/icon.utils';
import { Pagination } from '@app/shared/components/pagination/pagination';

export type ServiceStatusFilter = 'all' | 'published' | 'draft';

@Component({
  selector: 'app-admin-services-page',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, Pagination],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-services-page.html',
})
export class AdminServicesPage implements OnInit, OnDestroy {
  private servicesApp = inject(ServicesApplicationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router, { optional: true });

  services = signal<ServiceDto[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  search = signal('');
  filterStatus = signal<ServiceStatusFilter>('all');
  counts = signal<{ all: number; published: number; draft: number }>({
    all: 0,
    published: 0,
    draft: 0,
  });

  currentPage = signal(1);
  itemsPerPage = signal(20);
  totalItems = signal(0);
  totalPages = computed(() =>
    Math.max(1, Math.ceil(this.totalItems() / this.itemsPerPage()))
  );

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private querySub?: Subscription;
  private lastQueryKey = '';

  ngOnInit(): void {
    this.querySub = this.route.queryParams.subscribe(params => {
      const page = Math.max(1, parseInt(params['_page'], 10) || 1);
      const status: ServiceStatusFilter =
        params['status'] === 'published' || params['status'] === 'draft'
          ? params['status']
          : 'all';
      const q = typeof params['q'] === 'string' ? params['q'] : '';
      const key = this.buildQueryKey(page, status, q);
      if (key === this.lastQueryKey) {
        return;
      }
      this.lastQueryKey = key;
      this.currentPage.set(page);
      this.filterStatus.set(status);
      this.search.set(q);
      void this.loadServices();
    });
    void this.loadCounts();
  }

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.querySub?.unsubscribe();
  }

  private buildQueryKey(page: number, status: ServiceStatusFilter, q: string): string {
    return JSON.stringify([page, status, q.trim()]);
  }

  private syncQueryParams(): void {
    if (!this.router) return;
    const page = this.currentPage();
    const status = this.filterStatus();
    const q = this.search().trim();

    this.lastQueryKey = this.buildQueryKey(page, status, q);
    const queryParams: Record<string, string | number> = {};
    if (page > 1) queryParams['_page'] = page;
    if (status !== 'all') queryParams['status'] = status;
    if (q) queryParams['q'] = q;

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      replaceUrl: true,
    });
  }

  async loadServices(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const isPublishedFilter =
        this.filterStatus() === 'published'
          ? true
          : this.filterStatus() === 'draft'
          ? false
          : undefined;

      const res = await this.servicesApp.getPaginatedServices({
        page: this.currentPage(),
        limit: this.itemsPerPage(),
        search: this.search().trim() || undefined,
        isPublished: isPublishedFilter,
      });

      this.services.set(res.data);
      this.totalItems.set(res.total);
    } catch (e: unknown) {
      console.error('Error cargando servicios:', e);
      this.services.set([]);
      this.totalItems.set(0);
      this.error.set('No se pudieron cargar los servicios. Intentá nuevamente.');
    } finally {
      this.loading.set(false);
    }
  }

  async loadCounts(): Promise<void> {
    try {
      const [all, published, draft] = await Promise.all([
        this.servicesApp.getPaginatedServices({ page: 1, limit: 1 }),
        this.servicesApp.getPaginatedServices({ page: 1, limit: 1, isPublished: true }),
        this.servicesApp.getPaginatedServices({ page: 1, limit: 1, isPublished: false }),
      ]);
      this.counts.set({
        all: all.total,
        published: published.total,
        draft: draft.total,
      });
    } catch (e) {
      console.warn('No se pudieron obtener los contadores de servicios:', e);
    }
  }

  onSearchChange(): void {
    this.currentPage.set(1);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      this.syncQueryParams();
      void this.loadServices();
    }, 300);
  }

  onFilterStatusChange(status: ServiceStatusFilter): void {
    this.filterStatus.set(status);
    this.currentPage.set(1);
    this.syncQueryParams();
    void this.loadServices();
  }

  changePage(page: number): void {
    const safePage = Math.max(1, Math.min(page, this.totalPages()));
    this.currentPage.set(safePage);
    this.syncQueryParams();
    void this.loadServices();
  }

  serviceIcon(service: ServiceDto): string {
    return normalizeIconClass(service.icon, 'fa-tools');
  }

  durationLabel(minutes: number | null | undefined): string {
    if (!minutes || minutes <= 0) return 'Sin definir';
    if (minutes >= 1440) {
      const days = Math.round(minutes / 1440);
      return `${days} d`;
    }
    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
    }
    return `${minutes} min`;
  }

  async duplicateService(id: string): Promise<void> {
    if (!confirm('¿Deseas duplicar este servicio?')) return;
    this.error.set(null);
    try {
      this.loading.set(true);
      await this.servicesApp.duplicateService(id);
      await Promise.all([this.loadServices(), this.loadCounts()]);
    } catch (err: unknown) {
      this.error.set(
        'Error al duplicar el servicio: ' + (err instanceof Error ? err.message : 'Error desconocido')
      );
      this.loading.set(false);
    }
  }

  async deleteService(id: string): Promise<void> {
    if (!confirm('¿Estás seguro de eliminar este servicio? Se despublicará de la web.')) return;
    this.error.set(null);
    try {
      this.loading.set(true);
      await this.servicesApp.deleteService(id);
      await Promise.all([this.loadServices(), this.loadCounts()]);
    } catch (e: unknown) {
      console.error('Error eliminando servicio:', e);
      this.error.set('No se pudo eliminar el servicio.');
      this.loading.set(false);
    }
  }
}
