
import { TestBed } from '@angular/core/testing';
import { AdminRepairService } from './admin-repair.service';
import { RepairRepository } from '../../domain/repositories/repair.repository';
import { AuthService } from '@app/core/services/auth.service';
import { IEventBus } from '@app/core/events/event-bus.interface';
import { CustomerService } from '@app/features/customers/application/services/customer.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { BranchService } from '@app/core/services/branch.service';
import { WhatsappService } from '@app/core/services/whatsapp.service';
import { RepairWorkflowService } from './repair-workflow.service';
import { ICustomerDeviceRepository } from '@app/features/devices/domain/repositories/customer-device.repository';
import { of } from 'rxjs';

describe('AdminRepairService', () => {
    let service: AdminRepairService;
    let mockRepository: any;
    let mockAuthService: any;
    let mockBranchContextService: any;
    let mockBranchService: any;
    let mockEventBus: any;

    beforeEach(() => {
        mockRepository = {
            getById: jest.fn(),
            getAdminList: jest.fn(),
            getWorkshopSummary: jest.fn(),
            delete: jest.fn()
        };

        mockAuthService = {
            getCurrentUser: jest.fn(),
            waitForAuth: jest.fn().mockResolvedValue({ user: null, session: null, profile: null }),
            getUserProfile: jest.fn()
        };

        mockBranchContextService = {
            getBranchId: jest.fn()
        };

        mockBranchService = {
            currentBranch: jest.fn(),
            getAllAdminBranches: jest.fn(),
            resolveEffectiveBranchId: jest.fn(),
            resolveAdminScopeBranchId: jest.fn().mockReturnValue(null)
        };

        mockEventBus = {
            publish: jest.fn(),
            on: jest.fn().mockReturnValue(of()),
        };

        TestBed.configureTestingModule({
            providers: [
                AdminRepairService,
                { provide: RepairRepository, useValue: mockRepository },
                { provide: AuthService, useValue: mockAuthService },
                { provide: IEventBus, useValue: mockEventBus },
                { provide: CustomerService, useValue: {} },
                { provide: BranchContextService, useValue: mockBranchContextService },
                { provide: BranchService, useValue: mockBranchService },
                { provide: WhatsappService, useValue: {} },
                { provide: RepairWorkflowService, useValue: {} },
                { provide: ICustomerDeviceRepository, useValue: {} }
            ]
        });

        service = TestBed.inject(AdminRepairService);
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    it('should throw an error if trying to get admin list unauthenticated', async () => {
        mockAuthService.getCurrentUser.mockReturnValue(null);

        await expect(service.getAdminList()).rejects.toThrow('Usuario no autenticado');
    });

    it('should get a repair by id', async () => {
        const fakeRepair = { id: '123', device_model: 'iPhone 13' };
        mockRepository.getById.mockReturnValue(of(fakeRepair));

        const result = await service.getById('123');

        expect(result).toEqual(fakeRepair);
        expect(mockRepository.getById).toHaveBeenCalledWith('123');
    });

    it('CRITICAL: update() should preserve originalRepair.device_id when device_model is not changed', async () => {
        const originalRepair = {
            id: 'rep-1',
            device_id: 'dev-original-uuid',
            customer_id: 'cust-1',
            current_status_id: 1,
            device_model: 'iPhone 13'
        };
        mockRepository.getById.mockReturnValue(of(originalRepair));

        const mockWorkflowService = {
            processUpdateRepair: jest.fn().mockResolvedValue(undefined)
        };
        (service as any).repairWorkflowService = mockWorkflowService;

        // User updates only status
        await service.update('rep-1', { current_status_id: 3 });

        expect(mockWorkflowService.processUpdateRepair).toHaveBeenCalledWith(
            'rep-1',
            expect.objectContaining({
                current_status_id: 3,
                device_id: 'dev-original-uuid'
            })
        );
    });

    it('CRITICAL: update() should pass originalRepair.device_id to upsertDevice when device_model IS changed', async () => {        const originalRepair = {
            id: 'rep-2',
            device_id: 'dev-existing-uuid',
            customer_id: 'cust-2',
            current_status_id: 1,
            device_model: 'iPhone 11'
        };
        mockRepository.getById.mockReturnValue(of(originalRepair));

        const mockDeviceRepo = {
            ensureModelExists: jest.fn().mockReturnValue(of('model-iphone13-id')),
            upsertDevice: jest.fn().mockReturnValue(of('dev-existing-uuid'))
        };
        const mockWorkflowService = {
            processUpdateRepair: jest.fn().mockResolvedValue(undefined)
        };
        (service as any).customerDeviceRepository = mockDeviceRepo;
        (service as any).repairWorkflowService = mockWorkflowService;

        await service.update('rep-2', { device_model: 'iPhone 13 Pro', brand_id: 'brand-apple' });

        expect(mockDeviceRepo.upsertDevice).toHaveBeenCalledWith({
            deviceId: 'dev-existing-uuid',
            userId: 'cust-2',
            modelId: 'model-iphone13-id',
            type: undefined,
            imei: undefined,
            passcode: undefined
        });

        expect(mockWorkflowService.processUpdateRepair).toHaveBeenCalledWith(
            'rep-2',
            expect.objectContaining({
                device_model: 'iPhone 13 Pro',
                device_id: 'dev-existing-uuid'
            })
        );
    });

    describe('admin data scope (dashboard and listing must agree)', () => {
        beforeEach(() => {
            mockAuthService.getCurrentUser.mockReturnValue({ id: 'user-1' });
            mockAuthService.getUserProfile.mockResolvedValue({ role: 'super_admin', branch_id: 'branch-profile' });
            mockRepository.getAdminList.mockReturnValue(of([]));
            mockRepository.getWorkshopSummary.mockReturnValue(of({ inWorkshop: 0 }));
        });

        it('queries the whole tenant (no branch filter) for global roles without a selection', async () => {
            mockBranchService.resolveAdminScopeBranchId.mockReturnValue(null);

            await service.getAdminList(10, 0, 'x');
            await service.getWorkshopSummary(1, 2026);

            expect(mockBranchService.resolveAdminScopeBranchId).toHaveBeenCalledWith(
                expect.objectContaining({ role: 'super_admin' })
            );
            expect(mockRepository.getAdminList).toHaveBeenCalledWith(
                expect.objectContaining({ branch_id: undefined, includeOrphans: false })
            );
            expect(mockRepository.getWorkshopSummary).toHaveBeenCalledWith(undefined, false, 1, 2026);
        });

        it('restricts to the resolved branch for staff roles', async () => {
            mockBranchService.resolveAdminScopeBranchId.mockReturnValue('branch-staff');

            await service.getAdminList();

            expect(mockRepository.getAdminList).toHaveBeenCalledWith(
                expect.objectContaining({ branch_id: 'branch-staff' })
            );
        });
    });

    describe('update(): branch ownership and completed_at', () => {
        let mockWorkflowService: { processUpdateRepair: jest.Mock };

        beforeEach(() => {
            mockWorkflowService = { processUpdateRepair: jest.fn().mockResolvedValue(undefined) };
            (service as any).repairWorkflowService = mockWorkflowService;
        });

        it('never reassigns branch_id on edit (keeps the original attribution)', async () => {
            mockRepository.getById.mockReturnValue(of({
                id: 'rep-branch',
                customer_id: 'cust-1',
                current_status_id: 1,
                branch_id: 'branch-original'
            }));

            await service.update('rep-branch', { branch_id: 'branch-other', notes: 'x' });

            expect(mockWorkflowService.processUpdateRepair).toHaveBeenCalledWith(
                'rep-branch',
                expect.objectContaining({ branch_id: 'branch-original' })
            );
        });

        it('does not invent a branch when the original order had none', async () => {
            mockRepository.getById.mockReturnValue(of({
                id: 'rep-nobranch',
                customer_id: 'cust-1',
                current_status_id: 1,
                branch_id: null
            }));

            await service.update('rep-nobranch', { branch_id: 'branch-other' });

            const payload = mockWorkflowService.processUpdateRepair.mock.calls[0][1];
            expect(payload.branch_id).toBeUndefined();
        });

        it('does not overwrite completed_at when an already delivered order is re-saved', async () => {
            mockRepository.getById.mockReturnValue(of({
                id: 'rep-done',
                customer_id: 'cust-1',
                current_status_id: 6,
                completed_at: '2026-01-01T10:00:00.000Z'
            }));

            await service.update('rep-done', { current_status_id: 6, notes: 'edited' });

            const payload = mockWorkflowService.processUpdateRepair.mock.calls[0][1];
            expect(payload.completed_at).toBeUndefined();
        });

        it('sets completed_at only on a real transition to a final status', async () => {
            mockRepository.getById.mockReturnValue(of({
                id: 'rep-transition',
                customer_id: 'cust-1',
                current_status_id: 5
            }));

            await service.update('rep-transition', { current_status_id: 6 });

            const payload = mockWorkflowService.processUpdateRepair.mock.calls[0][1];
            expect(typeof payload.completed_at).toBe('string');
        });

        it('does not set completed_at when moving to a non-final status', async () => {
            mockRepository.getById.mockReturnValue(of({
                id: 'rep-open',
                customer_id: 'cust-1',
                current_status_id: 1
            }));

            await service.update('rep-open', { current_status_id: 3 });

            const payload = mockWorkflowService.processUpdateRepair.mock.calls[0][1];
            expect(payload.completed_at).toBeUndefined();
        });
    });
});
