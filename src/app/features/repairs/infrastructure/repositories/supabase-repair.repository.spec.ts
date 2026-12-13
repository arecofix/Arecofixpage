import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { SupabaseRepairRepository } from './supabase-repair.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { LoggerService } from '@app/core/services/logger.service';
import { TenantService } from '@app/core/services/tenant.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { SupabaseErrorHandlerService } from '@app/core/services/supabase-error-handler.service';
import { SupabaseStorageService } from '@app/core/services/supabase-storage.service';

describe('SupabaseRepairRepository.getAdminList', () => {
  let repo: SupabaseRepairRepository;
  let repairsChain: any;
  let profilesChain: any;
  let mockSupabase: any;

  const createChain = (resolvedValue: any) => {
    const chain: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      lte: jest.fn().mockReturnThis(),
      then: (resolve: (val: any) => void) => Promise.resolve(resolvedValue).then(resolve),
    };
    return chain;
  };

  beforeEach(() => {
    repairsChain = createChain({ data: [], error: null });
    profilesChain = createChain({
      data: [{ id: 'client-1', first_name: 'Juan', last_name: 'Perez', phone: '1155667788' }],
      error: null,
    });

    mockSupabase = {
      from: jest.fn((table: string) => (table === 'profiles' ? profilesChain : repairsChain)),
    };

    TestBed.configureTestingModule({
      providers: [
        SupabaseRepairRepository,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: LoggerService, useValue: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } },
        { provide: TenantService, useValue: { getTenantId: () => '11111111-1111-1111-1111-111111111111' } },
        { provide: BranchContextService, useValue: { getBranchId: () => 'de967f68-7b15-44c0-bc98-952ccf06e1e5' } },
        { provide: SupabaseErrorHandlerService, useValue: { handleError: jest.fn() } },
        { provide: SupabaseStorageService, useValue: { uploadFile: jest.fn() } },
      ],
    });

    repo = TestBed.inject(SupabaseRepairRepository);
  });

  it('should resolve matching client_ids and combine branch+orphans with search in a single .or() call', async () => {
    await firstValueFrom(
      repo.getAdminList({
        branch_id: 'de967f68-7b15-44c0-bc98-952ccf06e1e5',
        includeOrphans: true,
        searchTerm: 'Juan, (Perez)',
      }),
    );

    expect(profilesChain.or).toHaveBeenCalledTimes(1);
    expect(repairsChain.or).toHaveBeenCalledTimes(1);

    const orArg = repairsChain.or.mock.calls[0][0] as string;
    expect(orArg).toContain('and(branch_id.eq.de967f68-7b15-44c0-bc98-952ccf06e1e5,or(');
    expect(orArg).toContain('and(branch_id.is.null,or(');
    expect(orArg).toContain('client_id.in.(client-1)');
    expect(orArg).not.toContain('(Perez)');
  });

  it('should include repair_number.eq when searching a numeric ticket number', async () => {
    profilesChain = createChain({ data: [], error: null });

    await firstValueFrom(
      repo.getAdminList({
        branch_id: '22222222-2222-2222-2222-222222222222',
        includeOrphans: false,
        searchTerm: '#452',
      }),
    );

    const orArg = repairsChain.or.mock.calls[0][0] as string;
    expect(orArg).toContain('repair_number.eq.452');
    expect(orArg).toContain('tracking_code.ilike.%#452%');
  });

  it('should count all active workshop repairs in getWorkshopSummary without filtering counts by current month created_at', async () => {
    const countsChain = createChain({
      data: [
        { current_status_id: 1 }, // PENDING_DIAGNOSIS
        { current_status_id: 2 }, // SUPPLY_MANAGEMENT
        { current_status_id: 3 }, // IN_PROGRESS
        { current_status_id: 5 }, // READY_FOR_PICKUP
      ],
      error: null,
    });
    const profitChain = createChain({
      data: [{ final_cost: 15000, spare_part_cost: 5000 }],
      error: null,
    });

    countsChain.lte = jest.fn().mockReturnValue(countsChain);
    profitChain.gte = jest.fn().mockReturnValue(profitChain);
    profitChain.lte = jest.fn().mockReturnValue(profitChain);

    let callIndex = 0;
    mockSupabase.from.mockImplementation(() => (callIndex++ === 0 ? countsChain : profitChain));

    const summary = await firstValueFrom(
      repo.getWorkshopSummary('de967f68-7b15-44c0-bc98-952ccf06e1e5', true),
    );

    expect(summary).toEqual({
      inWorkshop: 3,
      readyToPickup: 1,
      pendingParts: 1,
      thisMonthProfit: 10000,
    });
    expect(countsChain.gte).not.toHaveBeenCalled();
  });
});

describe('SupabaseRepairRepository.update', () => {
  interface State {
    persisted: { data: { current_status_id: number } | null; error: unknown };
    updateResult: { data: Array<{ id: string }> | null; error: unknown };
    payloads: Array<Record<string, unknown>>;
    history: Array<Record<string, unknown>>;
  }

  let repo: SupabaseRepairRepository;
  let state: State;

  const createChain = () => {
    const chain: any = {};
    chain.eq = jest.fn(() => chain);
    chain.is = jest.fn(() => chain);
    chain.select = jest.fn(() => chain);
    chain.update = jest.fn((payload: Record<string, unknown>) => {
      state.payloads.push(payload);
      return chain;
    });
    chain.maybeSingle = jest.fn(() => Promise.resolve(state.persisted));
    chain.insert = jest.fn((payload: Record<string, unknown>) => {
      state.history.push(payload);
      return Promise.resolve({ error: null });
    });
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(state.updateResult).then(resolve, reject);
    return chain;
  };

  beforeEach(() => {
    state = {
      persisted: { data: { current_status_id: 1 }, error: null },
      updateResult: { data: [{ id: 'rep-1' }], error: null },
      payloads: [],
      history: [],
    };

    const mockSupabase: any = {
      from: jest.fn(() => createChain()),
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
      rpc: jest.fn().mockResolvedValue({ error: null }),
    };

    TestBed.configureTestingModule({
      providers: [
        SupabaseRepairRepository,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: LoggerService, useValue: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } },
        { provide: TenantService, useValue: { getTenantId: () => '11111111-1111-1111-1111-111111111111' } },
        { provide: BranchContextService, useValue: { getBranchId: () => null } },
        { provide: SupabaseErrorHandlerService, useValue: { handleError: jest.fn() } },
        { provide: SupabaseStorageService, useValue: { uploadFile: jest.fn() } },
      ],
    });

    repo = TestBed.inject(SupabaseRepairRepository);
  });

  it('updates the row and logs the status history once when the status really changes', async () => {
    state.persisted = { data: { current_status_id: 1 }, error: null };

    await firstValueFrom(repo.update('rep-1', { current_status_id: 3, technician_notes: 'ok' }));

    expect(state.payloads[0]).toMatchObject({ current_status_id: 3, technician_notes: 'ok' });
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toMatchObject({ repair_id: 'rep-1', status_type_id: 3 });
  });

  it('does not duplicate history when the status did not change', async () => {
    state.persisted = { data: { current_status_id: 3 }, error: null };

    await firstValueFrom(repo.update('rep-1', { current_status_id: 3, technician_notes: 'edit' }));

    expect(state.payloads).toHaveLength(1);
    expect(state.history).toHaveLength(0);
  });

  it('rejects when the update affects 0 rows (RLS or branch filter excluded the order)', async () => {
    state.updateResult = { data: [], error: null };

    await expect(
      firstValueFrom(repo.update('rep-1', { current_status_id: 3 })),
    ).rejects.toThrow(/no existe o no tenés permisos/i);

    // The history insert must not happen for a write that never landed
    expect(state.history).toHaveLength(0);
  });

  it('rejects when PostgREST returns a permission error', async () => {
    state.updateResult = { data: null, error: { code: '42501', message: 'permission denied for table repairs' } };

    await expect(
      firstValueFrom(repo.update('rep-1', { current_status_id: 3 })),
    ).rejects.toMatchObject({ code: '42501' });

    expect(state.history).toHaveLength(0);
  });
});
