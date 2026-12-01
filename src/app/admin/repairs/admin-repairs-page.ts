import {
  Component,
  inject,
  OnInit,
  signal,
  computed,
  effect,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { Repair } from '@app/features/repairs/domain/entities/repair.entity';
import { AdminRepairService } from '@app/features/repairs/application/services/admin-repair.service';
import { RepairStatusUtils } from '@app/features/repairs/domain/utils/repair-status.utils';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { TranslationService } from '@app/core/services/translation.service';
import { OfflineSyncService } from '@app/core/services/offline-sync.service';
import { SearchInputComponent } from '@app/shared/components/search-input/search-input.component';

@Component({
  selector: 'app-admin-repairs-page',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, ScrollingModule, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-repairs-page.html',
})
export class AdminRepairsPage implements OnInit {
  private repairService = inject(AdminRepairService);
  private branchContextService = inject(BranchContextService);
  offlineSyncService = inject(OfflineSyncService); // Injected to manage offline form submissions
  public t = inject(TranslationService).t;

  getDeviceIcon(type?: string): string {
    if (!type) return 'fas fa-mobile-alt text-gray-400 dark:text-gray-500';
    const lowerType = type.toLowerCase();
    if (lowerType === 'printer' || lowerType === 'impresora')
      return 'fas fa-print text-gray-400 dark:text-gray-500';
    if (lowerType === 'notebook' || lowerType === 'laptop')
      return 'fas fa-laptop text-gray-400 dark:text-gray-500';
    if (lowerType === 'tablet')
      return 'fas fa-tablet-alt text-gray-400 dark:text-gray-500';
    if (lowerType === 'desktop' || lowerType === 'pc')
      return 'fas fa-desktop text-gray-400 dark:text-gray-500';
    if (lowerType === 'console')
      return 'fas fa-gamepad text-gray-400 dark:text-gray-500';
    if (lowerType === 'tv') return 'fas fa-tv text-gray-400 dark:text-gray-500';
    return 'fas fa-mobile-alt text-gray-400 dark:text-gray-500';
  }

  constructor() {
    // React to branch changes globally (also runs on initial component creation)
    effect(() => {
      const branchId = this.branchContextService.currentBranchId();
      untracked(() => {
        this.loadRepairs();
        this.loadSummary();
      });
    });
  }
  repairs = signal<Repair[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  // Statistics and Summary
  summary = signal<{ inWorkshop: number; pendingParts: number; readyToPickup: number; thisMonthProfit: number }>({
    inWorkshop: 0,
    readyToPickup: 0,
    pendingParts: 0,
    thisMonthProfit: 0,
  });

  // Search and Filter signals
  searchTerm = signal('');
  filterType = signal('all');

  // Pagination
  pageOffset = signal(0);
  pageSize = signal(25);
  hasMore = signal(true);
  loadingMore = signal(false);

  private loadSeq = 0;

  // Mapped repairs with precalculated UI properties to avoid template function calls
  mappedRepairs = computed(() => {
    const type = this.filterType();

    return this.repairs()
      .filter((repair) => this.matchesDeviceType(repair.device_type, type))
      .map((repair) => {
        // Pre-calculate warranty status
        let warrantyLabel = 'N/A';
        let warrantyClass = 'badge-ghost opacity-50';
        if (repair.received_at) {
          const receivedDate = new Date(repair.received_at);
          const diffTime = Math.abs(
            this.date.getTime() - receivedDate.getTime(),
          );
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays <= 30) {
            warrantyLabel = 'EN GARANTÍA';
            warrantyClass = 'badge-success';
          } else {
            warrantyLabel = 'VENCIDA';
            warrantyClass = 'badge-ghost opacity-50';
          }
        }

        return {
          ...repair,
          ui: {
            statusClass: RepairStatusUtils.getAdminBadgeClass(
              repair.current_status_id,
            ),
            statusLabel: RepairStatusUtils.getStatusUI(repair.current_status_id)
              .label,
            warrantyLabel,
            warrantyClass,
          },
        };
      });
  });

  // Derived statistics from Global Summary
  inWorkshopCount = computed(() => this.summary().inWorkshop);
  readyToPickupCount = computed(() => this.summary().readyToPickup);
  pendingPartsCount = computed(() => this.summary().pendingParts);

  // Profit Statistics from Global Summary
  thisMonthProfitGlobal = computed(() => this.summary().thisMonthProfit);

  date = new Date();

  async ngOnInit() {
    // Initial data loading is already performed reactively by constructor effect on branch context resolution.
  }

  async loadSummary() {
    try {
      const summary = await this.repairService.getWorkshopSummary();
      this.summary.set(summary);
    } catch (e) {
      console.warn('Error loading workshop summary', e);
    }
  }

  async loadRepairs(append = false) {
    const requestSeq = ++this.loadSeq;

    if (append) {
      this.loadingMore.set(true);
    } else {
      this.loading.set(true);
      this.pageOffset.set(0);
      this.hasMore.set(true);
    }

    this.error.set(null);
    try {
      const data = await this.repairService.getAdminList(
        this.pageSize(),
        this.pageOffset(),
        this.searchTerm(),
      );

      // Ignore stale out-of-order responses
      if (requestSeq !== this.loadSeq) return;

      if (append) {
        this.repairs.set([...this.repairs(), ...data]);
      } else {
        this.repairs.set(data);
      }

      this.hasMore.set(data.length === this.pageSize());
    } catch (e) {
      if (requestSeq !== this.loadSeq) return;
      this.error.set('Error al cargar las reparaciones: ' + (e as Error).message);
    } finally {
      if (requestSeq === this.loadSeq) {
        this.loading.set(false);
        this.loadingMore.set(false);
      }
    }
  }

  loadMore() {
    if (this.loading() || this.loadingMore() || !this.hasMore()) return;
    this.pageOffset.update((v) => v + this.pageSize());
    this.loadRepairs(true);
  }

  onSearch(term: string) {
    this.searchTerm.set(term);
    this.loadRepairs();
  }

  clearFilters() {
    this.searchTerm.set('');
    this.filterType.set('all');
    this.loadRepairs();
  }

  private matchesDeviceType(deviceType: string | undefined, filter: string): boolean {
    if (filter === 'all') return true;
    const normalized = (deviceType || '').toLowerCase();
    if (normalized.includes(filter.toLowerCase())) return true;
    if (filter === 'smartphone') {
      return (
        !deviceType ||
        normalized.includes('celular') ||
        normalized.includes('phone') ||
        normalized.includes('móvil')
      );
    }
    return false;
  }

  async deleteRepair(id: string) {
    if (!confirm('¿Estás seguro de eliminar este registro de reparación?'))
      return;

    const previousRepairs = this.repairs();

    // 1. Optimistic Update
    this.repairs.update((current) => current.filter((r) => r.id !== id));

    try {
      // 2. Server call
      await this.repairService.delete(id);
      // Optional: updated summary after deletion
      this.loadSummary();
    } catch (e) {
      // 3. Rollback
      this.repairs.set(previousRepairs);
      alert('Error al eliminar la reparación: ' + (e as Error).message);
    }
  }

  onScroll(index: number) {
    const total = this.mappedRepairs().length;
    // index is the first visible item. Viewport shows ~6 items (600px / 100px).
    // We trigger when the last visible item is within 5 items of the total.
    const lastVisibleItem = index + 6;
    if (
      lastVisibleItem >= total - 5 &&
      this.hasMore() &&
      !this.loadingMore() &&
      !this.loading()
    ) {
      this.loadMore();
    }
  }

  async syncOfflineRepairs() {
    await this.offlineSyncService.syncAll();
    // After syncing, reload repairs to fetch the newly synced ones from the database
    this.loadRepairs();
    this.loadSummary();
  }

  trackById(index: number, item: Repair): string {
    return item.id;
  }
}
