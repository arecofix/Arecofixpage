import { SupabaseClient } from '@supabase/supabase-js';
import { inject } from '@angular/core';
import { SupabaseErrorHandlerService } from '../services/supabase-error-handler.service';
import { TenantService } from '../services/tenant.service';
import { Observable, from, map } from 'rxjs';
import { TENANT_CONSTANTS } from '../constants/tenant.constants';
import { LoggerService } from '../services/logger.service';
import { BranchContextService } from '../services/branch-context.service';
import { assertUuid } from '../utils/uuid.utils';

/**
 * Base Repository (SaaS Architecture)
 * Provides centralized CRUD logic with automatic multi-tenant isolation.
 * Implements DRY principle for pagination and error handling.
 */
export abstract class BaseRepository<T extends { id?: string; tenant_id?: string }> {
    protected abstract tableName: string;
    
    protected isGlobalTable: boolean = false;
    protected useSoftDeletes: boolean = false;
    protected suppressAuthNotifications: boolean = false;
    protected useBranchIsolation: boolean = false;
    protected useStrictBranchIsolation: boolean = false;

    protected tenantService = inject(TenantService);
    protected errorHandler = inject(SupabaseErrorHandlerService);
    protected branchContextService = inject(BranchContextService, { optional: true });

    constructor(
        protected supabase: SupabaseClient,
        protected logger: LoggerService
    ) { }

    /**
     * Applies SaaS context and soft-delete filters to a query.
     * Note: While RLS mathematically isolates data on the server, we MUST
     * include the tenant_id in the query so that the Offline IndexedDB
     * cache keys are unique per tenant. Otherwise, offline caches would cross-pollinate
     * on shared devices.
     */
    protected applyTenantFilter<Q extends { eq?: Function, is?: Function, or?: Function }>(query: Q): Q {
        let enhancedQuery: any = query;

        if (!this.isGlobalTable) {
            const rawTenantId = this.tenantService.getTenantId();
            const validTenantId = assertUuid(rawTenantId);
            if (validTenantId && validTenantId !== TENANT_CONSTANTS.FALLBACK_ID) {
                if (enhancedQuery && typeof enhancedQuery.eq === 'function') {
                    enhancedQuery = enhancedQuery.eq('tenant_id', validTenantId);
                } else if (enhancedQuery) {
                    console.warn(`[BaseRepository] applyTenantFilter: .eq() missing on query for ${this.tableName}`);
                }
            }
        }

        if (this.useSoftDeletes) {
            if (enhancedQuery && typeof enhancedQuery.is === 'function') {
                enhancedQuery = enhancedQuery.is('deleted_at', null);
            }
        }

        if (this.branchContextService) {
            const rawBranchId = this.branchContextService.getBranchId();
            const validBranchId = assertUuid(rawBranchId);
            // La sucursal central ve absolutamente todo (bypassea el aislamiento por sucursal)
            const isCentralBranch = validBranchId === TENANT_CONSTANTS.CENTRAL_BRANCH_ID || !validBranchId;
            
            if (validBranchId && enhancedQuery && !isCentralBranch) {
                if (this.useStrictBranchIsolation && typeof enhancedQuery.eq === 'function') {
                    enhancedQuery = enhancedQuery.eq('branch_id', validBranchId);
                } else if (this.useBranchIsolation && typeof enhancedQuery.or === 'function') {
                    enhancedQuery = enhancedQuery.or(`branch_id.eq.${validBranchId},branch_id.is.null`);
                }
            }
        }

        return enhancedQuery;
    }

    /**
     * Adds tenant_id to a payload for inserts/upserts if not a global table.
     */
    protected sanitizePayload(item: Partial<T>): Partial<T> {
        if (this.isGlobalTable) return { ...item };
        
        let payload = { ...item } as Record<string, unknown>;
        const rawTenantId = this.tenantService.getTenantId();
        const validTenantId = assertUuid(rawTenantId);
        if (validTenantId && validTenantId !== TENANT_CONSTANTS.FALLBACK_ID) {
            payload['tenant_id'] = validTenantId;
        }
        
        if ((this.useBranchIsolation || this.useStrictBranchIsolation) && this.branchContextService) {
            const rawBranchId = this.branchContextService.getBranchId();
            const validBranchId = assertUuid(rawBranchId);
            if (validBranchId && validBranchId !== TENANT_CONSTANTS.FALLBACK_ID && payload['branch_id'] === undefined) {
                payload['branch_id'] = validBranchId;
            }
        }
        
        return payload as Partial<T>;
    }

    /**
     * Internal helper to fetch data in chunks (Supabase 1000 row limit workaround).
     */
    private async fetchPaginated(
        queryBuilder: () => any,
        options?: { column?: string; ascending?: boolean; select?: string }
    ): Promise<T[]> {
        let allData: T[] = [];
        let fromIdx = 0;
        let hasMore = true;
        const CHUNK = 1000;

        while (hasMore) {
            let query: any = queryBuilder();
            query = this.applyTenantFilter(query);

            if (options?.column && typeof query.order === 'function') {
                query = query.order(options.column, { ascending: options.ascending ?? true });
            }

            const { data, error } = await query.range(fromIdx, fromIdx + CHUNK - 1);

            if (error) {
                this.errorHandler.handleError(error, `PaginatedFetch ${this.tableName}`, this.suppressAuthNotifications);
                throw error;
            }

            const batch = Array.isArray(data) ? data : (data ? [data] : []);
            allData = [...allData, ...batch];
            
            if (batch.length < CHUNK) {
                hasMore = false;
            } else {
                fromIdx += CHUNK;
            }
        }
        return allData;
    }

    getAll(options?: { column?: string; ascending?: boolean; select?: string }): Observable<T[]> {
        return from(this.fetchPaginated(
            () => this.supabase.from(this.tableName).select(options?.select || '*'),
            options
        ));
    }

    getPaginated(
        page: number = 1,
        limit: number = 10,
        options?: { column?: string; ascending?: boolean; select?: string }
    ): Observable<{ data: T[]; total: number }> {
        const start = (page - 1) * limit;
        const end = start + limit - 1;

        let query = this.supabase.from(this.tableName).select(options?.select || '*', { count: 'exact' });
        query = this.applyTenantFilter(query);

        if (options?.column) {
            query = query.order(options.column, { ascending: options.ascending ?? true });
        }

        query = query.range(start, end);

        return from(query).pipe(
            map(({ data, count, error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `getPaginated ${this.tableName}`, this.suppressAuthNotifications);
                }
                return { data: (data || []) as unknown as T[], total: count || 0 };
            })
        );
    }

    getById(id: string, options?: { select?: string }): Observable<T | null> {
        let query = this.supabase.from(this.tableName).select(options?.select || '*').eq('id', id);
        query = this.applyTenantFilter(query);

        return from(query.maybeSingle()).pipe(
            map(({ data, error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `getById ${this.tableName}`, this.suppressAuthNotifications);
                }
                return data as T | null;
            })
        );
    }

    create(item: Partial<T>): Observable<T> {
        const payload = this.sanitizePayload(item);

        return from(
            this.supabase
                .from(this.tableName)
                .insert(payload as never)
                .select()
                .single()
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `create ${this.tableName}`, this.suppressAuthNotifications);
                }
                return data as T;
            })
        );
    }

    update(id: string, item: Partial<T>): Observable<T> {
        const cleanPayload: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
            if (key !== 'id' && key !== 'tenant_id' && value !== undefined) {
                cleanPayload[key] = value;
            }
        }

        if (Object.keys(cleanPayload).length === 0) {
            return this.getById(id).pipe(
                map((data) => (data || item) as T)
            );
        }

        let query = this.supabase.from(this.tableName).update(cleanPayload as never).eq('id', id);
        query = this.applyTenantFilter(query);

        return from(query.select().single()).pipe(
            map(({ data, error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `update ${this.tableName}`, this.suppressAuthNotifications);
                }
                return data as T;
            })
        );
    }

    delete(id: string): Observable<void> {
        let query = this.supabase.from(this.tableName).delete().eq('id', id);
        query = this.applyTenantFilter(query);

        return from(query).pipe(
            map(({ error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `delete ${this.tableName}`, this.suppressAuthNotifications);
                }
            })
        );
    }

    getWhere(
        column: string,
        value: string | number | boolean | null,
        options?: { column?: string; ascending?: boolean; select?: string }
    ): Observable<T[]> {
        return from(this.fetchPaginated(
            () => this.supabase.from(this.tableName).select(options?.select || '*').eq(column, value),
            options
        ));
    }

    count(): Observable<number> {
        let query = this.supabase
            .from(this.tableName)
            .select('*', { count: 'exact', head: true });
            
        query = this.applyTenantFilter(query);

        return from(query).pipe(
            map(({ count, error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `count ${this.tableName}`, this.suppressAuthNotifications);
                }
                return count || 0;
            })
        );
    }

    /** Bulk update scoped to current tenant (avoids cross-tenant writes). */
    bulkUpdateByIds(ids: string[], payload: Partial<T>): Observable<void> {
        if (!ids.length) return from(Promise.resolve());

        let query = this.supabase.from(this.tableName).update(payload as never).in('id', ids);
        query = this.applyTenantFilter(query);

        return from(query).pipe(
            map(({ error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `bulkUpdate ${this.tableName}`, this.suppressAuthNotifications);
                }
            })
        );
    }

    /** Soft-delete many rows (sets deleted_at) with tenant scope. */
    bulkSoftDeleteByIds(ids: string[]): Observable<void> {
        return this.bulkUpdateByIds(ids, { deleted_at: new Date().toISOString() } as unknown as Partial<T>);
    }

    /** Hard-delete many rows with tenant scope. */
    bulkHardDeleteByIds(ids: string[]): Observable<void> {
        if (!ids.length) return from(Promise.resolve());

        let query = this.supabase.from(this.tableName).delete().in('id', ids);
        query = this.applyTenantFilter(query);

        return from(query).pipe(
            map(({ error }) => {
                if (error) {
                    this.errorHandler.handleError(error, `bulkDelete ${this.tableName}`, this.suppressAuthNotifications);
                }
            })
        );
    }
}
