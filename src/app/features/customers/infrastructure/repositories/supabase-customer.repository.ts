import { Injectable, inject } from '@angular/core';
import { BaseRepository } from '@app/core/repositories/base.repository';
import { UserProfile, UserRole } from '@app/features/authentication/domain/entities/user.entity';
import { LoggerService } from '@app/core/services/logger.service';
import { Observable, from, map, switchMap } from 'rxjs';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { AuthService } from '@app/core/services/auth.service';
import { BranchContextService } from '@app/core/services/branch-context.service';

export interface UnifiedClientRow extends UserProfile {
  source: 'repair' | 'profile';
  repair_count: number;
  order_count: number;
  repairs?: Array<{ id: string }>;
  orders?: Array<{ id: string }>;
}

interface CreateClientInput {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  address?: string;
  dni?: string;
}

interface SupabaseListResponse<T> {
  data: T[] | null;
  error: unknown;
  count?: number | null;
}

interface BranchFilterableQuery<Q> {
  in(column: string, values: string[]): Q;
  eq(column: string, value: string): Q;
}

@Injectable({
  providedIn: 'root',
})
export class SupabaseCustomerRepository extends BaseRepository<UserProfile> {
  protected override tableName = 'profiles';
  protected override isGlobalTable = false;
  protected override useStrictBranchIsolation = true;
  protected override useSoftDeletes = true;

  private authService = inject(AuthService);
  protected override branchContextService = inject(BranchContextService);

  constructor() {
    const supabase = inject(SUPABASE_CLIENT);
    const logger = inject(LoggerService);
    super(supabase, logger);
  }

  private applyBranchFilter<Q extends BranchFilterableQuery<Q>>(query: Q): Q {
    const profile = this.authService.getCurrentProfile();
    const contextBranchId = this.branchContextService.getBranchId();
    const isCentralBranch =
      contextBranchId === 'de967f68-7b15-44c0-bc98-952ccf06e1e5' || !contextBranchId;

    if (!isCentralBranch) {
      const branchId = contextBranchId || profile?.branch_id;
      if (branchId) {
        const sharedBranches = ['de967f68-7b15-44c0-bc98-952ccf06e1e5'];
        return sharedBranches.includes(branchId)
          ? query.in('branch_id', sharedBranches)
          : query.eq('branch_id', branchId);
      }
    }
    return query;
  }

  private executeListQuery<T>(
    query: PromiseLike<SupabaseListResponse<T>>,
    context: string
  ): Observable<T[]> {
    return from(query).pipe(
      map(({ data, error }) => {
        if (error) this.errorHandler.handleError(error, context);
        return data ?? [];
      })
    );
  }

  createClient(item: CreateClientInput): Observable<UserProfile> {
    const branchId = this.branchContextService.getBranchId();
    const clientPayload: Partial<UserProfile> = {
      id: crypto.randomUUID(),
      role: UserRole.USER,
      is_guest: true,
      branch_id: branchId || undefined,
      first_name: item.first_name,
      last_name: item.last_name || '',
      email: item.email || '',
      phone: item.phone || '',
      address: item.address || '',
      dni: item.dni || '',
      is_active: true,
    };
    return this.create(clientPayload);
  }

  findByEmailOrPhone(email?: string, phone?: string): Observable<UserProfile | null> {
    if (!email && !phone) return from(Promise.resolve(null));
    const tenantId = this.tenantService.getTenantId();
    let query = this.supabase.from(this.tableName).select('*').eq('tenant_id', tenantId);

    if (email && phone) {
      query = query.or(`email.eq.${email},phone.eq.${phone}`);
    } else if (email) {
      query = query.eq('email', email);
    } else if (phone) {
      query = query.eq('phone', phone);
    }

    return from(
      query.limit(1).maybeSingle() as unknown as PromiseLike<{
        data: UserProfile | null;
        error: unknown;
      }>
    ).pipe(map(({ data }) => data));
  }

  searchClients(query: string, limit: number = 20): Observable<UserProfile[]> {
    let dbQuery = this.supabase
      .from(this.tableName)
      .select('*')
      .or('role.eq.user,is_guest.eq.true');

    dbQuery = this.applyTenantFilter(dbQuery);
    dbQuery = this.applyBranchFilter(dbQuery);

    if (query && query.trim()) {
      const q = query.trim();
      dbQuery = dbQuery.or(
        `first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`
      );
    }

    return this.executeListQuery<UserProfile>(
      dbQuery.limit(limit) as unknown as PromiseLike<SupabaseListResponse<UserProfile>>,
      'searchClients'
    );
  }

  getRecentClients(limit: number = 20): Observable<UserProfile[]> {
    let dbQuery = this.supabase
      .from(this.tableName)
      .select('*')
      .or('role.eq.user,is_guest.eq.true');

    dbQuery = this.applyTenantFilter(dbQuery);
    dbQuery = dbQuery.order('created_at', { ascending: false }).limit(limit);

    return this.executeListQuery<UserProfile>(
      dbQuery as unknown as PromiseLike<SupabaseListResponse<UserProfile>>,
      'getRecentClients'
    );
  }

  getUnifiedClients(): Observable<UnifiedClientRow[]> {
    let dbQuery = this.supabase
      .from(this.tableName)
      .select('*, repairs:repairs!repairs_client_id_fkey(id), orders:orders(id)')
      .or('role.eq.user,is_guest.eq.true');

    dbQuery = this.applyTenantFilter(dbQuery);

    return from(
      dbQuery as unknown as PromiseLike<SupabaseListResponse<UnifiedClientRow>>
    ).pipe(
      map(({ data, error }) => {
        if (error) {
          this.logger.warn(
            'Error fetching unified clients with counts, trying fallback without relations',
            error
          );
          return null;
        }
        return (data ?? []).map((c) => ({
          ...c,
          source: (c.is_guest ? 'repair' : 'profile') as 'repair' | 'profile',
          repair_count: c.repairs?.length || 0,
          order_count: c.orders?.length || 0,
        }));
      }),
      switchMap((result) => {
        if (result !== null) return from([result]);
        return this.getUnifiedClientsFallback();
      })
    );
  }

  getPaginatedUnifiedClients(
    page: number,
    limit: number,
    searchTerm?: string
  ): Observable<{ data: UnifiedClientRow[]; total: number }> {
    const start = (page - 1) * limit;
    const end = start + limit - 1;

    let dbQuery = this.supabase
      .from('v_unified_clients')
      .select('*', { count: 'exact' })
      .eq('tenant_id', this.tenantService.getTenantId());

    if (searchTerm && searchTerm.trim()) {
      const q = searchTerm.trim();
      dbQuery = dbQuery.or(
        `first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,dni.ilike.%${q}%`
      );
    }

    dbQuery = dbQuery.order('created_at', { ascending: false }).range(start, end);

    return from(
      dbQuery as unknown as PromiseLike<SupabaseListResponse<UnifiedClientRow>>
    ).pipe(
      map(({ data, error, count }) => {
        if (error) {
          this.logger.error('Error fetching paginated unified clients from view', error);
          this.errorHandler.handleError(error, 'getPaginatedUnifiedClients');
        }
        return { data: data ?? [], total: count ?? 0 };
      })
    );
  }

  private getUnifiedClientsFallback(): Observable<UnifiedClientRow[]> {
    let dbQuery = this.supabase
      .from(this.tableName)
      .select('*')
      .or('role.eq.user,is_guest.eq.true');

    dbQuery = this.applyTenantFilter(dbQuery);

    return this.executeListQuery<UserProfile>(
      dbQuery as unknown as PromiseLike<SupabaseListResponse<UserProfile>>,
      'getUnifiedClients fallback'
    ).pipe(
      map((rows) =>
        rows.map((c) => ({
          ...c,
          source: (c.is_guest ? 'repair' : 'profile') as 'repair' | 'profile',
          repair_count: 0,
          order_count: 0,
        }))
      )
    );
  }
}
