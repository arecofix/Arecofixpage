import {
  Component,
  OnInit,
  inject,
  signal,
  effect,
  ChangeDetectionStrategy,
  computed,
  untracked,
  DestroyRef,
  PLATFORM_ID,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '@app/core/services/auth.service';
import { BranchService } from '@app/core/services/branch.service';
import { UserProfile } from '@app/shared/interfaces/user.interface';
import { Branch } from '@app/shared/interfaces/branch.interface';
import { PreferencesService } from '@app/shared/services/preferences.service';
import { NotificationService } from '@app/core/services/notification.service';
import { AccessibilitySidebarComponent } from '@app/shared/components/accessibility-sidebar/accessibility-sidebar.component';
import { LockScreenComponent } from '@app/shared/components/lock-screen/lock-screen.component';
import { AdminTabBarComponent } from './components/admin-tab-bar/admin-tab-bar.component';
import { TabService } from '@app/core/services/tab.service';
import { FavoritesService } from '@app/core/services/favorites.service';
import { TenantService } from '@app/core/services/tenant.service';
import { MenuBuilderService, MenuItem } from '@app/core/services/menu-builder.service';

interface BrandingSettings {
  logo_url?: string;
  primary_color?: string;
}

interface AppNotification {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  type?: string;
  payload?: { route?: string };
}

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    AccessibilitySidebarComponent,
    LockScreenComponent,
    AdminTabBarComponent,
  ],
  templateUrl: './admin-layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host-context(body.is-tauri) .drawer-side,
    :host-context(body.is-tauri) .drawer-open > .drawer-side {
      height: calc(100vh - 65px) !important;
      top: 65px !important;
    }
    :host-context(body.is-tauri) .drawer-content.h-screen {
      height: calc(100vh - 65px) !important;
    }
  `],
})
export class AdminLayout implements OnInit {
  public authService = inject(AuthService);
  public branchService = inject(BranchService);
  public tenantService = inject(TenantService);
  public notificationService = inject(NotificationService);
  public router = inject(Router);
  public preferencesService = inject(PreferencesService);
  public tabService = inject(TabService);
  public favoritesService = inject(FavoritesService);
  public menuBuilder = inject(MenuBuilderService);

  private destroyRef = inject(DestroyRef);
  private platformId = inject(PLATFORM_ID);

  public highContrast = toSignal(this.preferencesService.highContrast$, { initialValue: false });
  public fontSize = toSignal(this.preferencesService.fontSize$, { initialValue: 16 });
  public currentLang = toSignal(this.preferencesService.language$, { initialValue: 'es' as 'es' | 'en' });

  public currentUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    { initialValue: this.router.url }
  );

  public branches = signal<Branch[]>([]);
  public currentAssignedBranch = signal<Branch | null>(null);
  public userProfile = signal<UserProfile | null>(null);
  public isMainMenuOpen = signal(true);
  public isNotifOpen = signal(false);
  public branchBranding = signal<{ logo: string; name: string }>({
    logo: '/assets/img/brands/logo/logo-normal.PNG',
    name: 'Arecofix',
  });

  public navigationItems = signal<MenuItem[]>([]);
  public currentBranchId = this.branchService.currentBranchId;

  public isSuperAdmin = computed(() => this.authService.isSuperAdmin());

  public canSwitchBranch = computed(() => {
    const role = this.userProfile()?.role;
    return this.isSuperAdmin() || role === 'tenant_owner';
  });

  public isLibreriaZaona = computed(() => {
    const branch = this.branchService.currentBranch();
    return !!(
      branch?.slug?.toLowerCase()?.includes('zaona') ||
      branch?.name?.toLowerCase()?.includes('zaona')
    );
  });

  public isCurrentFavorite = computed(() => {
    return this.favoritesService.isFavorite(this.currentUrl());
  });

  constructor() {
    effect(() => {
      const branch = this.branchService.currentBranch();
      const lang = this.currentLang();
      const currentItems = untracked(this.navigationItems);

      const newItems = this.menuBuilder.buildMenuForBranch(branch, lang, currentItems);
      this.navigationItems.set(newItems);
      this.updateBranding(branch);
    });

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        if (isPlatformBrowser(this.platformId)) {
          this.preferencesService.closeSidebar();
        }
        this.closeDrawerOnMobile();
      });
  }

  async ngOnInit() {
    this.authService.authState$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(async (state) => {
        this.userProfile.set(state.profile);
        const role = state.profile?.role;
        if (this.isSuperAdmin() || role === 'tenant_owner') {
          await this.loadAllBranches();
        }
      });

    this.notificationService.loadNotifications();
    this.notificationService.subscribeToRealtime();

    this.authService.currentBranch$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((assignedBranch: Branch | null) => {
        this.currentAssignedBranch.set(assignedBranch);
        if (assignedBranch) {
          this.ensureBranchInList(assignedBranch);
          this.handleAssignedBranchLogic(assignedBranch);
        }
      });
  }

  private closeDrawerOnMobile() {
    if (isPlatformBrowser(this.platformId)) {
      const drawerCheckbox = document.getElementById('admin-drawer') as HTMLInputElement;
      if (drawerCheckbox && drawerCheckbox.checked) {
        drawerCheckbox.checked = false;
      }
    }
  }

  /**
   * Keeps the shell branding aligned with the active admin scope.
   * IMPORTANT: never clear the selected branch here. Doing it on every
   * /admin/* navigation silently reset the scope to "global", so the dashboard
   * and the repairs listing resolved different branches for the same session.
   */
  /**
   * NOTE: the shell branding is driven by the effect() in the constructor, which
   * tracks the active branch signal. That is why the previous per-navigation
   * reset of the branch (which made the dashboard and the repairs list resolve
   * different scopes) is gone: nothing needs to run on navigation.
   */

  private ensureBranchInList(assignedBranch: Branch) {
    if (!this.branches().find((b) => b.id === assignedBranch.id)) {
      this.branches.update((list) => [...list, assignedBranch]);
    }
  }

  private handleAssignedBranchLogic(assignedBranch: Branch) {
    if (!this.isSuperAdmin()) {
      this.branchService.setCurrentBranch(assignedBranch);
    }
    // Global roles stay on "Sede Central" (global scope) until they explicitly
    // pick a branch; auto-assigning their profile branch caused the dashboard
    // and the repairs list to disagree about the current scope.
  }

  // TrackBy estable
  public trackByMenu(index: number, item: MenuItem): string {
    return item.path || item.title;
  }

  public async logout() {
    await this.authService.signOut();
    this.router.navigate(['/login']);
  }

  public toggleNotif(event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.isNotifOpen.update((v) => !v);
  }

  public closeNotif() {
    this.isNotifOpen.set(false);
  }

  public async handleNotificationClick(notif: AppNotification) {
    this.closeNotif();
    await this.notificationService.markAsRead(notif.id);

    if (notif.payload?.route) {
      this.router.navigate([notif.payload.route]);
    } else if (this.isMessageNotification(notif)) {
      this.router.navigate(['/admin/messages']);
    }
  }

  private isMessageNotification(notif: AppNotification): boolean {
    return (
      notif.type === 'message' ||
      notif.type === 'chat' ||
      notif.title?.toLowerCase().includes('mensaje') ||
      notif.title?.toLowerCase().includes('message')
    );
  }

  private async loadAllBranches() {
    const data = await this.branchService.getAllAdminBranches();
    this.branches.set(data);
  }

  public onBranchSelected(event: Event) {
    const branchId = (event.target as HTMLSelectElement).value;
    if (!branchId) {
      this.branchService.setCurrentBranch(null);
      this.updateBranding(null);
      this.router.navigate(['/admin']);
      return;
    }
    const branch = this.branches().find((b) => b.id === branchId);
    if (branch) {
      this.branchService.setCurrentBranch(branch);
      this.updateBranding(branch);
      this.router.navigate([`/${branch.slug}/admin`]);
    }
  }

  // ✅ FIX: Inmutabilidad en la expansión del menú
  public onParentClick(item: MenuItem) {
    let targetState = false;

    if (!this.isMainMenuOpen()) {
      this.isMainMenuOpen.set(true);
      targetState = true;
    } else {
      targetState = !item.expanded;
    }

    this.navigationItems.update((items) =>
      items.map((i) => (i === item ? { ...i, expanded: targetState } : i))
    );

    if (item.path) {
      this.router.navigate([item.path]);
    }
  }

  private updateBranding(branch: Branch | null) {
    if (!branch) {
      const tenant = this.tenantService.getCurrentTenant();
      const tenantName = tenant ? tenant.name.toUpperCase() : 'ARECOFIX CENTRAL';

      this.branchBranding.set({
        logo: '/assets/img/brands/logo/logo-normal.PNG',
        name: tenantName,
      });
      this.removePrimaryColor();
      return;
    }

    const branding = branch.branding_settings as BrandingSettings;
    this.branchBranding.set({
      logo: branding?.logo_url || '/assets/img/brands/logo/logo-normal.PNG',
      name: branch.name,
    });

    this.setPrimaryColor(branding?.primary_color);
  }

  private setPrimaryColor(color?: string) {
    if (!isPlatformBrowser(this.platformId)) return;
    if (color) {
      document.documentElement.style.setProperty('--primary-branch-color', color);
    } else {
      this.removePrimaryColor();
    }
  }

  private removePrimaryColor() {
    if (isPlatformBrowser(this.platformId)) {
      document.documentElement.style.removeProperty('--primary-branch-color');
    }
  }

  public toggleSidebar() {
    this.preferencesService.toggleSidebar();
  }

  public toggleMainMenu() {
    this.isMainMenuOpen.update((v) => !v);
  }

  public toggleCurrentFavorite() {
    const url = this.router.url;
    let currentRoute = this.router.routerState.root;
    while (currentRoute.firstChild) {
      currentRoute = currentRoute.firstChild;
    }

    const title = currentRoute.snapshot.data['title'] ||
      currentRoute.snapshot.routeConfig?.title ||
      'Favorito';

    this.favoritesService.toggleFavorite({ url, title: String(title) });
  }
}