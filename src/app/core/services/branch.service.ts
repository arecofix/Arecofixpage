import { Injectable, inject, signal, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth.service';
import { Product } from '@app/features/products/domain/entities/product.entity';
import { Observable, firstValueFrom } from 'rxjs';
import { TenantService } from './tenant.service';
import { BranchRepository } from '../repositories/branch.repository';
import { SUPABASE_CLIENT } from '../di/supabase-token';
import { LoggerService } from './logger.service';

import { Branch } from '@app/shared/interfaces/branch.interface';
export type { Branch };

import { BranchContextService } from './branch-context.service';
import { PublicBranchIdentityResolver } from '../application/identity/public-branch-identity.resolver';
import { SupabaseService } from './supabase.service';
import { assertUuid } from '../utils/uuid.utils';

@Injectable({
  providedIn: 'root'
})
export class BranchService {
  private auth = inject(AuthService);
  private tenantService = inject(TenantService);
  private branchRepo = inject(BranchRepository);
  private supabase = inject(SUPABASE_CLIENT);
  private supabaseService = inject(SupabaseService);
  private logger = inject(LoggerService);
  private branchContextService = inject(BranchContextService);
  private publicResolver = inject(PublicBranchIdentityResolver);
  private _currentBranch = signal<Branch | null>(null);
  public currentBranch = this._currentBranch.asReadonly();
  public currentBranchId = computed(() => this._currentBranch()?.id || null);

  // Simple runtime cache for branches by slug
  private branchCache = new Map<string, Branch>();

  constructor() {
    this.hydrateFromStorage();
    this.clearSelectionOnSignOut();
  }

  /**
   * A shared phone must never inherit the previous admin's branch scope.
   * The admin branch lives in BranchService (not in the auth state), so when the
   * session ends we drop the selection and the persisted id here; otherwise the
   * next user resolved `resolveAdminScopeBranchId()` to a branch they cannot see
   * (empty listings and wrong KPIs).
   */
  private clearSelectionOnSignOut(): void {
    if (typeof window === 'undefined') return;
    this.auth.authState$
      .pipe(takeUntilDestroyed())
      .subscribe((state) => {
        if (state.isInitialized && !state.user) this.clearSelection();
      });
  }

  /** Clears the active admin branch selection (memory + localStorage + context). */
  clearSelection(): void {
    this.setCurrentBranch(null);
  }

  /**
   * Carga la sucursal guardada en persistencia local
   */
  private async hydrateFromStorage() {
    if (typeof window === 'undefined' || !window.localStorage) return;

    // Si estamos cargando directamente la URL de Sede Central, ignoramos la hidratación del caché
    const path = window.location.pathname;
    const pathSegments = path.split('/').filter(s => s);
    if (pathSegments.length > 0 && pathSegments[0] === 'admin') {
      this.setCurrentBranch(null);
      return;
    }

    const savedId = localStorage.getItem('arecofix_current_branch_id');
    const validId = assertUuid(savedId);
    if (validId) {
      try {
        await this.setBranchById(validId);
      } catch (e) {
        console.warn('[BranchService] Hydration failed:', e);
      }
    } else if (savedId) {
      // Clear corrupt values like 'undefined', 'null', 'global'
      localStorage.removeItem('arecofix_current_branch_id');
      this.setCurrentBranch(null);
    }
  }

  /**
   * Establece la sucursal activa en el contexto actual
   */
  setCurrentBranch(branch: Branch | null): void {
    this._currentBranch.set(branch);
    
    // Update BranchContextService
    this.branchContextService.setBranchId(branch?.id || null);
    if (typeof window !== 'undefined' && window.localStorage) {
      if (branch) {
        const validId = assertUuid(branch.id);
        if (branch.slug) this.branchCache.set(branch.slug, branch);
        if (validId) {
          localStorage.setItem('arecofix_current_branch_id', validId);
        } else {
          localStorage.removeItem('arecofix_current_branch_id');
        }
      } else {
        localStorage.removeItem('arecofix_current_branch_id');
      }
    }
  }

  /**
   * Sets the active branch by its unique ID.
   * If ID is null or 'global', it resets to the global context.
   */
  async setBranchById(id: string | null): Promise<void> {
    const validId = assertUuid(id);
    if (!validId || id === 'global') {
      this.setCurrentBranch(null);
      return;
    }

    if (this._currentBranch()?.id === validId) return;

    // 1. Intentar resolver de forma pública segura vía RPC anti-enumeración (sin tax_id ni bank_info)
    const publicIdentity = await this.publicResolver.resolveById(validId);
    if (publicIdentity) {
      const branch: Branch = {
        id: publicIdentity.id,
        name: publicIdentity.name,
        official_name: publicIdentity.officialName || undefined,
        slug: publicIdentity.slug,
        address: publicIdentity.address || '',
        is_active: true,
        global_markup_percentage: 0,
        contact_phone: publicIdentity.contactPhone || undefined,
        whatsapp_number: publicIdentity.whatsappNumber || undefined,
        contact_email: publicIdentity.contactEmail || undefined,
        branding_settings: publicIdentity.brandingSettings as Branch['branding_settings'],
        tenant_id: publicIdentity.tenantId,
        updated_at: publicIdentity.updatedAt,
      };
      if (branch.slug) this.branchCache.set(branch.slug, branch);
      this.setCurrentBranch(branch);
      return;
    }

    // 2. Si no es pública o es ruta autenticada, delegar al repositorio bajo RLS
    const branches = await firstValueFrom(this.branchRepo.getWhere('id', validId));
    if (branches && branches.length > 0) {
      const branch = branches[0] as Branch;
      if (branch.slug) this.branchCache.set(branch.slug, branch);
      this.setCurrentBranch(branch);
    } else {
      console.warn('[BranchService] Branch not found by ID:', validId);
      this.setCurrentBranch(null);
    }
  }

  /**
   * Obtiene el ID de la sucursal activa
   */
  getCurrentBranchId(): string | null {
    return this._currentBranch()?.id || null;
  }

  /**
   * Resolves the most appropriate branch ID for an operation.
   * Priority: Active Context > Provided Profile > Global Profile Context > SuperAdmin Central Fallback.
   */
  async resolveEffectiveBranchId(inputProfile?: any): Promise<string | null> {
    // 1. Check current active signal context
    const contextId = this.currentBranchId();
    if (contextId) return contextId;

    // 2. Check provided or global user profile assignment
    const profile = inputProfile || this.auth.getCurrentProfile();
    if (profile?.branch_id) return profile.branch_id;

    // 3. SuperAdmin or Admin/Owner Fallback to Central Branch
    const role = profile?.role;
    if (this.auth.isSuperAdmin() || role === 'tenant_owner' || role === 'admin') {
      try {
        const branches = await this.getAllAdminBranches();
        const central = branches.find(b => b.name?.toLowerCase().includes('central')) || branches[0];
        return central?.id || null;
      } catch (err) {
        this.logger.error('[BranchService] Failed to resolve fallback branch', err);
      }
    }

    return null;
  }

  /**
   * Resolves the data scope used by every admin surface (dashboard KPIs, listings, summaries).
   * Single source of truth so a KPI and its detail table can never disagree:
   *  1. An explicitly selected branch in the UI always wins.
   *  2. super_admin / tenant_owner without a selection operate globally (null = all branches).
   *  3. Any other role is restricted to its assigned branch.
   */
  resolveAdminScopeBranchId(profile?: { role?: string | null; branch_id?: string | null } | null): string | null {
    const contextId = this.getCurrentBranchId();
    if (contextId) return contextId;

    const currentProfile = profile ?? this.auth.getCurrentProfile();
    const role = currentProfile?.role;

    if (this.auth.isSuperAdmin() || role === 'tenant_owner') return null;

    return currentProfile?.branch_id || null;
  }

  /**
   * Obtiene la información completa de una sucursal basándose en su slug
   */
  async getBranchBySlug(slug: string): Promise<Branch | null> {
    if (!slug) return null;
    
    // Check cache first
    if (this.branchCache.has(slug)) {
      return this.branchCache.get(slug)!;
    }

    // Lista de palabras reservadas para evitar consultas innecesarias y errores 406
    const reservedSlugs = [
      'admin', 'login', 'register', 'perfil', 'nosotros', 'contacto', 
      'servicios', 'academy', 'checkout', 'posts', 'tracking', 'blog', 
      'portfolio', 'productos', 'categories', 'repuestos', 'gsm', 'fixtecnicos', 'recursos',
      'api', 'static', 'assets'
    ];
    
    if (reservedSlugs.includes(slug.toLowerCase())) {
      return null;
    }

    // 1. Intentar resolver de forma pública segura vía RPC anti-enumeración (sin tax_id ni bank_info)
    const publicIdentity = await this.publicResolver.resolveBySlug(slug);
    if (publicIdentity) {
      const branch: Branch = {
        id: publicIdentity.id,
        name: publicIdentity.name,
        official_name: publicIdentity.officialName || undefined,
        slug: publicIdentity.slug,
        address: publicIdentity.address || '',
        is_active: true,
        global_markup_percentage: 0,
        contact_phone: publicIdentity.contactPhone || undefined,
        whatsapp_number: publicIdentity.whatsappNumber || undefined,
        contact_email: publicIdentity.contactEmail || undefined,
        branding_settings: publicIdentity.brandingSettings as Branch['branding_settings'],
        tenant_id: publicIdentity.tenantId,
        updated_at: publicIdentity.updatedAt,
      };
      this.branchCache.set(slug, branch);
      return branch;
    }

    // 2. Si es una ruta autenticada y el RPC no encontró datos, delegar al repositorio bajo RLS
    const branches = await firstValueFrom(this.branchRepo.getWhere('slug', slug));
    if (!branches || branches.length === 0 || !branches[0].is_active) {
      return null;
    }
    const branch = branches[0] as Branch;
    this.branchCache.set(slug, branch);
    return branch;
  }

  /**
   * Obtiene todos los productos aplicables a una sucursal, aplicando el margen de 
   * reventa para aquellos productos globales que vengan de la central.
   */
  async getBranchCatalog(branchId: string, globalMarkup: number): Promise<Product[]> {
    // Consulta robusta con soporte para UUIDs y filtrado de catálogo activo.
    const { data: products, error } = await this.supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .or(`branch_id.eq.${branchId},is_global.is.true`);

    if (error) {
      console.error('[BranchService] Catalog error:', error);
      return [];
    }
    
    if (!products) return [];

    return this.applyMarkupMapping(products as Product[], branchId, globalMarkup);
  }

  /**
   * Mapea un array de productos, alterando su precio si el producto es global
   * y no le pertenece nativamente a esta sucursal (reventa).
   */
  public applyMarkupMapping(products: Product[], currentBranchId: string, markupPercentage: number): Product[] {
    return products.map(product => {
      // Si el producto pertenece a la sucursal actual (fue creado por un admin de ahí),
      // no le aplicamos markup. Lo respeta crudo.
      // Si el producto es global (Central) y no fue creado en esta sucursal, lo re-cotizamos.
      if (product.is_global && product.branch_id !== currentBranchId && markupPercentage > 0) {
        const multiplier = 1 + (markupPercentage / 100);
        return {
          ...product,
          price: product.price * multiplier,
          sale_price: product.sale_price ? product.sale_price * multiplier : undefined
        };
      }
      return product;
    });
  }

  // --- ADMIN SETTINGS METHODS ---

  async getAllAdminBranches(includeInactive = false): Promise<Branch[]> {
    if (!this.auth.isSuperAdmin()) {
      // Non-superadmins only see their own branch
      const branchId = this.getCurrentBranchId() || this.auth.getCurrentProfile()?.branch_id;
      if (branchId) {
        const { data, error } = await this.supabase
          .from('branches')
          .select('*')
          .eq('id', branchId);
        if (error) throw error;
        return (data as Branch[]) || [];
      }
      return [];
    }
    // SuperAdmin: fetch ALL branches across ALL tenants without tenant_id filter
    let query = this.supabase
      .from('branches')
      .select('*')
      .order('name', { ascending: true });

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data as Branch[]) || [];
  }

  async getPaginatedAdminBranches(page: number, limit: number, includeInactive = false): Promise<{ data: Branch[], total: number }> {
    if (!this.auth.isSuperAdmin()) {
      // Non-superadmins only see their own branch
      const branches = await this.getAllAdminBranches();
      return { data: branches, total: branches.length };
    }
    
    const start = (page - 1) * limit;
    const end = start + limit - 1;

    let query = this.supabase
      .from('branches')
      .select('*', { count: 'exact' })
      .order('name', { ascending: true })
      .range(start, end);

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }
      
    const { data, count, error } = await query;
    if (error) throw error;
    return { data: (data as Branch[]) || [], total: count || 0 };
  }

  async addBranch(payload: Partial<Branch>, slug: string): Promise<void> {
    const branding = payload.branding_settings || {
        logo_url: null,
        favicon_url: null,
        primary_color: '#3b82f6',
        owner_name: ''
    };

    await firstValueFrom(this.branchRepo.create({
        name: payload.name,
        address: payload.address,
        slug: slug,
        global_markup_percentage: payload.global_markup_percentage,
        is_active: payload.is_active,
        plan_id: payload.plan_id || 'basic',
        official_name: payload.official_name || payload.name,
        contact_email: payload.contact_email,
        contact_phone: payload.contact_phone,
        whatsapp_number: payload.whatsapp_number,
        tax_id: payload.tax_id,
        bank_info: payload.bank_info || {},
        branding_settings: branding,
        modules_config: payload.modules_config || {
            dashboard: true,
            repairs: false,
            inventory: false,
            customers: true
        }
    }));
  }

  async updateBranch(branch: Branch): Promise<void> {
    await firstValueFrom(this.branchRepo.update(branch.id, {
        name: branch.name,
        address: branch.address,
        slug: branch.slug,
        global_markup_percentage: branch.global_markup_percentage,
        is_active: branch.is_active,
        plan_id: branch.plan_id,
        official_name: branch.official_name,
        contact_email: branch.contact_email,
        contact_phone: branch.contact_phone,
        whatsapp_number: branch.whatsapp_number,
        tax_id: branch.tax_id,
        branding_settings: branch.branding_settings,
        modules_config: branch.modules_config,
        bank_info: branch.bank_info
    }));
  }

  async deleteBranch(id: string): Promise<void> {
    // Soft delete: desactiva la sucursal manteniendo la integridad referencial.
    const { error } = await this.supabase
      .from('branches')
      .update({ is_active: false })
      .eq('id', id);

    if (error) {
      this.logger.error('[BranchService] Error al desactivar sucursal', error);
      throw new Error(error.message || 'No se pudo desactivar la sucursal.');
    }

    // Invalida el caché del SupabaseService para la tabla branches
    this.supabaseService.clearCacheForTable('branches');
    // Limpia el caché local en memoria por slug
    this.branchCache.clear();
    // Si la sucursal borrada era la activa, la desestablece
    if (this._currentBranch()?.id === id) {
      this.setCurrentBranch(null);
    }
  }

  async toggleBranchStatus(branch: Branch): Promise<void> {
    const { error } = await this.supabase
      .from('branches')
      .update({ is_active: !branch.is_active })
      .eq('id', branch.id);

    if (error) {
      this.logger.error('[BranchService] Error al cambiar estado de sucursal', error);
      throw new Error(error.message || 'No se pudo cambiar el estado de la sucursal.');
    }

    // Invalida el caché del SupabaseService para la tabla branches
    this.supabaseService.clearCacheForTable('branches');
    this.branchCache.clear();
  }

  async uploadLogo(file: File): Promise<string> {
    return this.branchRepo.uploadLogo(file);
  }
}
