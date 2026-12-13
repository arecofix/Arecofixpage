import {
  Component,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  DestroyRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  from,
  catchError,
  of,
  finalize,
  firstValueFrom,
} from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '@app/core/services/auth.service';
import { CompanyService } from '@app/core/services/company.service';
import { BranchService } from '@app/core/services/branch.service';
import { AdminRepairService } from '@app/features/repairs/application/services/admin-repair.service';
import { AdminProductService } from '@app/admin/products/services/admin-product.service';
import { UpdateRepairUseCase } from '@app/features/repairs/application/use-cases/update-repair.use-case';
import {
  CreateRepairDto,
  RepairStatus,
  UpdateRepairDto,
  Repair,
  RepairPart,
  RepairOrderFormValue,
  UpdateRepairOrderPayload
} from '@app/features/repairs/domain/entities/repair.entity';
import { Customer } from '@app/features/customers/domain/entities/customer.entity';
import { PricingService } from '@app/core/services/pricing.service';
import { environment } from '@env/environment';
import { CustomerService } from '@app/features/customers/application/services/customer.service';
import { SupplierService } from '@app/features/customers/application/services/supplier.service';
import { Supplier } from '@app/features/customers/domain/entities/supplier.entity';
import { NotificationService } from '@app/core/services/notification.service';
import { RepairPdfService } from '@app/features/repairs/application/services/repair-pdf.service';
import { TenantService } from '@app/core/services/tenant.service';
import { RepairWorkflowService } from '@app/features/repairs/application/services/repair-workflow.service';
import { RepairCalculatorService } from '@app/features/repairs/application/services/repair-calculator.service';
import { SupabaseService } from '@app/core/services/supabase.service';
import { OfflineSyncService } from '@app/core/services/offline-sync.service';
import { CANONICAL_REPAIR_CATEGORIES, getCanonicalRepairCategory } from '@app/shared/utils/repair-category.utils';

import { Product } from '@app/features/products/domain/entities/product.entity';
import { UserProfile } from '@app/shared/interfaces/user.interface';
import { AdminLayout } from '@app/admin/layout/admin-layout';
import { ICustomerDeviceRepository } from '@app/features/devices/domain/repositories/customer-device.repository';
import { GenerateInvoiceButtonComponent } from './components/generate-invoice-button/generate-invoice-button.component';
import { RepairShortcutsService } from './services/repair-shortcuts.service';
import { buildRepairWhatsappUrl } from './services/repair-whatsapp-share.helper';

interface QuickShortcut {
  id: string;
  name: string;
  issue: string;
  report: string;
}

interface ClientView extends Partial<UserProfile> {
  displayName: string;
  dni?: string;
}

@Component({
  selector: 'app-admin-repair-form-page',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, GenerateInvoiceButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './admin-repair-form-page.html',
  styles: [`
    @media print {
      body {
        margin: 0 !important;
        padding: 0 !important;
        background: white !important;
      }
      .no-print {
        display: none !important;
      }
      .print-only {
        display: block !important;
        visibility: visible !important;
      }
      @page {
        size: 80mm auto;
        margin: 0;
      }
      .ticket-container {
        width: 72mm;
        margin: 0 auto;
        padding: 4mm 0;
        font-family: 'Courier New', Courier, monospace, sans-serif;
        font-size: 11px;
        color: #000;
        line-height: 1.2;
      }
      .ticket-title { font-size: 14px; font-weight: bold; text-align: center; margin-bottom: 5px; }
      .text-center { text-align: center; }
      .text-right { text-align: right; }
      .font-bold { font-weight: bold; }
      .mb-1 { margin-bottom: 0.25rem; }
      .mb-2 { margin-bottom: 0.5rem; }
      .mb-4 { margin-bottom: 1rem; }
      .mt-2 { margin-top: 0.5rem; }
      .mt-4 { margin-top: 1rem; }
      .border-b { border-bottom: 1px dashed #000; }
      .border-t { border-top: 1px dashed #000; }
      .border-y { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 4px 0; }
      .w-full { width: 100%; }
      .text-sm { font-size: 12px; }
      .text-xs { font-size: 10px; }
      .flex { display: flex; }
      .justify-between { justify-content: space-between; }
    }
    .print-only {
      display: none;
    }
  `]
})
export class AdminRepairFormPage implements OnInit, OnDestroy {
  // Helper interface for UI
  private clientView = (
    client: UserProfile | Partial<UserProfile>,
  ): ClientView => ({
    ...client,
    displayName:
      client.full_name ||
      `${client.first_name || ''} ${client.last_name || ''}`.trim() ||
      client.email ||
      'Sin nombre',
  });
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private companyService = inject(CompanyService);
  public branchService = inject(BranchService);
  private shortcutsService = inject(RepairShortcutsService);
  private repairService = inject(AdminRepairService);
  private updateRepairUseCase = inject(UpdateRepairUseCase);
  private productService = inject(AdminProductService);
  private auth = inject(AuthService);
  private pricingService = inject(PricingService);
  public tenantService = inject(TenantService);
  private customerService = inject(CustomerService);
  private supplierService = inject(SupplierService);
  private notificationService = inject(NotificationService);
  private repairPdfService = inject(RepairPdfService);
  private fb = inject(FormBuilder);
  private repairWorkflowService = inject(RepairWorkflowService);
  private repairCalculator = inject(RepairCalculatorService);
  private supabaseService = inject(SupabaseService);
  public offlineSyncService = inject(OfflineSyncService);
  private adminLayout = inject(AdminLayout, { optional: true });
  private destroyRef = inject(DestroyRef);
  private customerDeviceRepository = inject(ICustomerDeviceRepository);

  repairForm!: FormGroup;

  constructor() {
    if (!this.repairForm) {
      this.setupForm();
    }
  }

  // Shortcuts
  shortcuts = this.shortcutsService.shortcuts;
  selectedShortcutId = signal<string>('');

  id: string | null = null;
  date = new Date();

  // Initial form state matching entity structure
  initialFormState = {
    customer_id: '', // New field for DB binding
    customer_name: '',
    customer_phone: '',
    customer_email: '',
    customer_dni: '',
    device_model: '',
    device_type: 'smartphone',
    brand_id: null,
    imei: '',
    issue_description: '',
    current_status_id: RepairStatus.PENDING_DIAGNOSIS,
    estimated_cost: 0,
    final_cost: 0,
    technician_notes: '',
    checklist: {
      charger: false,
      battery: false,
      chip: false,
      sd: false,
      case: false,
    },
    security_pin: '',
    security_pattern: '',
    device_passcode: '',
    deposit_amount: 0,
    tracking_code: '',
    repair_number: 0,
    images: [] as string[],
    technical_labor_cost: 0,
    technical_report: '',
    parts:
      [] as RepairPart[],
    glass_upsell: false,
    whatsapp_notifications: true,
    spare_part_cost: 0,
  };

  // Keep some UI-only signals
  showProductModal = signal(false);
  activeSecurityTab = signal<'pin' | 'pattern' | 'passcode'>('pin');

  statusOptions = [
    {
      id: 1,
      label: 'Recibido / Pendiente',
      icon: 'fas fa-clipboard-list',
      color: 'text-amber-500',
    },
    {
      id: 2,
      label: 'Gestión de Repuestos',
      icon: 'fas fa-boxes',
      color: 'text-cyan-500',
    },
    {
      id: 3,
      label: 'En Reparación',
      icon: 'fas fa-tools',
      color: 'text-blue-500',
    },
    {
      id: 4,
      label: 'Control de Calidad',
      icon: 'fas fa-clipboard-check',
      color: 'text-indigo-500',
    },
    {
      id: 5,
      label: 'Listo para Entregar',
      icon: 'fas fa-check-circle',
      color: 'text-green-500',
    },
    {
      id: 6,
      label: 'Entregado',
      icon: 'fas fa-box-open',
      color: 'text-slate-500',
    },
    {
      id: 7,
      label: 'Cancelado',
      icon: 'fas fa-times-circle',
      color: 'text-rose-500',
    },
  ];

  readonly TAX_RATE = 0.21;
  searchQuery = signal('');
  manualPartName = signal('');
  manualPartPrice = signal<number>(0);
  manualPartCost = signal<number>(0);
  manualPartStock = signal<number>(1);
  parts = signal<
    RepairPart[]
  >([]);
  partsTotal = computed(() => {
    return this.parts().reduce((acc, curr) => acc + ((curr.unit_price_at_time || 0) * curr.quantity), 0);
  });
  images = signal<string[]>([]);
  brands = signal<{ id: string; name: string }[]>([]);
  suppliers = signal<Supplier[]>([]);

  // Reactive search streams
  private productSearch$ = new Subject<string>();
  private clientSearch$ = new Subject<string>();

  // This will be triggered whenever searchQuery changes from UI
  onSearchChange(query: string) {
    this.searchQuery.set(query);
    this.manualPartName.set(query);
    this.productSearch$.next(query);
  }

  private setupSearchStreams() {
    // Product Search Stream
    this.productSearch$
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        switchMap((query) => {
          const q = query.trim();
          const effectiveBranchId = this.branchService.getCurrentBranchId() || this.branchService.currentBranchId() || undefined;
          if (!q) {
            return from(
              this.productService.getProductsPaginated({ _per_page: 20, branch_id: effectiveBranchId }),
            );
          }
          if (q.length < 2) return of({ data: [] });

          this.searchingProducts.set(true);
          return from(
            this.productService.getProductsPaginated({ q, _per_page: 20, branch_id: effectiveBranchId }),
          ).pipe(
            catchError((err) => {
              console.error('Error searching products', err);
              return of({ data: [] });
            }),
            finalize(() => this.searchingProducts.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        const data = (response.data || []) as unknown as Product[];
        // Filter out products with 0 stock to prevent database constraint violations on repair save
        this.filteredProducts.set(data.filter((p) => (p.stock || 0) > 0));
        this.searchingProducts.set(false);
      });

    // Client Search Stream
    this.clientSearch$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((query) => {
          const q = query.trim();
          if (q.length < 2) return of([]);

          return from(this.customerService.searchClients(q)).pipe(
            catchError((err) => {
              console.error('Error searching clients', err);
              return of([]);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        if (data) {
          this.clients.set(data.map((c) => this.clientView(c as unknown as Partial<UserProfile>)));
        }
      });
  }

  searchingProducts = signal(false);
  filteredProducts = signal<Product[]>([]);

  async loadInitialProducts() {
    this.productSearch$.next('');
  }

  saving = signal<boolean>(false);
  canonicalCategories = CANONICAL_REPAIR_CATEGORIES;
  detectedIssueCategory = signal<string | null>(null);
  private lastSelectedClientName = '';
  error = signal<string | null>(null);
  loading = signal<boolean>(true);
  company = signal<unknown>(null);
  // Removed duplicate properties
  uploadingImages = signal(false);
  clients = signal<ClientView[]>([]);

  public missingBranch = computed(() => {
    // SuperAdmins are never 'missing' a branch (fall back to Central)
    if (this.auth.isSuperAdmin()) return false;
    return !this.branchService.currentBranchId();
  });

  async loadInitialClients() {
    try {
      const data = await this.customerService.getRecentClients();
      if (data) {
        this.clients.set(data.map((c) => this.clientView(c as unknown as Partial<UserProfile>)));
      }
    } catch (e) {
      console.error('Error loading clients', e);
    }
  }

  private setupForm() {
    this.repairForm = this.fb.group({
      customer_id: [''],
      device_id: [''],
      customer_name: ['', [Validators.required, Validators.minLength(3)]],
      customer_phone: [''],
      customer_email: ['', [Validators.email]],
      customer_dni: [''],
      device_model: ['', [Validators.required]],
      device_type: ['smartphone'],
      brand_id: [null],
      imei: [''],
      issue_description: ['', [Validators.required]],
      current_status_id: [RepairStatus.PENDING_DIAGNOSIS],
      estimated_cost: [0],
      final_cost: [0],
      technician_notes: [''],
      checklist: this.fb.group({
        charger: [false],
        battery: [false],
        chip: [false],
        sd: [false],
        case: [false],
        physical_condition: [''],
      }),
      security_pin: [''],
      security_pattern: [''],
      device_passcode: [''],
      deposit_amount: [0],
      technical_labor_cost: [0],
      technical_report: [''],
      glass_upsell: [false],
      whatsapp_notifications: [true],
      spare_part_cost: [0],
      tracking_code: [''],
      repair_number: [0],
      payment_method: ['efectivo'],
      warranty: [''],
      supplier_id: [null],
      surcharge_percentage: [0],
    });

    // Automatically recalculate final_cost based on estimated_cost and surcharge_percentage
    this.repairForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((val) => {
        const estimated = Number(val.estimated_cost) || 0;
        const surchargePct = Number(val.surcharge_percentage) || 0;

        // El Total del Servicio SIEMPRE debe ser igual al presupuestoEstimado + el valor del recargo calculado. NUNCA puede ser menor al presupuestoEstimado.
        // El Recargo en Dinero se calcula así: (presupuestoEstimado * recargoPorcentaje) / 100
        const surchargeAmount = (estimated * surchargePct) / 100;
        const newFinalCost = estimated + surchargeAmount;

        // Solo actualizar si el valor cambió para evitar loops infinitos
        if (this.repairForm.get('final_cost')?.value !== newFinalCost) {
          this.repairForm.patchValue(
            { final_cost: newFinalCost },
            { emitEvent: false },
          );
        }
      });

    // If the status is changed to CANCELLED (7), automatically remove warranty
    this.repairForm
      .get('current_status_id')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((statusId) => {
        if (statusId === RepairStatus.CANCELLED || statusId === 7) {
          this.repairForm.patchValue({ warranty: '' }, { emitEvent: false });
        }
      });
// Listen to issue_description changes to update detected category in real-time
    this.repairForm
      .get('issue_description')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((issue) => {
        this.detectedIssueCategory.set(issue?.trim() ? getCanonicalRepairCategory(issue) : null);
      });
  }

  onSelectClient(clientName: string) {
    this.clientSearch$.next(clientName);

    const client = this.clients().find((c) => c.displayName === clientName);
    if (client) {
      this.lastSelectedClientName = client.displayName || '';
      this.repairForm.patchValue({
        customer_id: client.id,
        customer_name: client.displayName,
        customer_phone: client.phone,
        customer_email: client.email,
        customer_dni: client.dni,
      });
    } else {
      this.repairForm.patchValue(
        {
          customer_id: null,
          client_id: null,
          customer_name: clientName,
        },
        { emitEvent: false },
      );
    }
  }

  async ngOnInit() {
    if (this.adminLayout) {
      this.adminLayout.isMainMenuOpen.set(false);
    }

    this.id = this.route.snapshot.paramMap.get('id');
    if (!this.repairForm) {
      this.setupForm();
    }
    this.setupSearchStreams();
    this.loadShortcuts();

    // Listen to changes in customer_name to clear customer_id if typed manually
    this.repairForm.get('customer_name')?.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((newName) => {
      const currentClientId = this.repairForm.get('customer_id')?.value;
      // If the name changed and it doesn't match the last explicitly selected or loaded client, clear the ID
      if (currentClientId && newName !== this.lastSelectedClientName) {
        this.repairForm.patchValue({ customer_id: null }, { emitEvent: false });
      }
    });

    await Promise.all([
      this.loadCompanySettings(),
      this.loadInitialClients(),
      this.loadBrands(),
      this.id ? this.loadRepair() : Promise.resolve(),
    ]);

    this.loadInitialProducts();
    this.loadSuppliers();
    this.loading.set(false);
  }

  async openProductModal() {
    this.showProductModal.set(true);
    if (this.filteredProducts().length === 0) {
      await this.loadInitialProducts();
    }
  }

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;

    this.uploadingImages.set(true);
    const uploadedUrls: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files.item(i);
        if (file) {
          const url = await this.repairService.uploadImage(file);
          uploadedUrls.push(url);
        }
      }

      const currentImages = this.images();
      this.images.set([...currentImages, ...uploadedUrls]);
      this.notificationService.showSuccess('Imágenes subidas correctamente.');
    } catch (e) {
      console.error('Error uploading images:', e);
      const message = e instanceof Error ? e.message : 'Unknown error';
      this.notificationService.showError('Error al subir imágenes: ' + message);
    } finally {
      this.uploadingImages.set(false);
      // Clear input
      input.value = '';
    }
  }

  removeImage(index: number) {
    this.images.update((imgs) => imgs.filter((_, i) => i !== index));
  }

  async loadCompanySettings() {
    try {
      const branchId = this.branchService.getCurrentBranchId();
      const data = await this.companyService.getSettings(branchId || undefined);
      if (data) {
        this.company.set(data);
      }
    } catch (error) {
      console.error('Error loading company settings', error);
    }
  }

  async loadBrands() {
    try {
      const { data } = await this.supabaseService
        .getClient()
        .from('brands')
        .select('id, name')
        .order('name');
      if (data) {
        this.brands.set(data);
      }
    } catch (error) {
      console.error('Error loading brands', error);
    }
  }

  async loadSuppliers() {
    try {
      const data = await this.supplierService.getAll();
      if (data) {
        this.suppliers.set(data);
      }
    } catch (error) {
      console.error('Error loading suppliers', error);
    }
  }

  addPart(product: Product) {
    const newPart = this.repairCalculator.buildNewPart(product, this.id || '');
    this.parts.update((p) => [...p, newPart]);
    this.calculateFinalCost();
  }

  async addManualProduct() {
    const manualName = this.manualPartName().trim() || this.searchQuery().trim() || 'Repuesto Genérico';
    const price = Math.max(0, Number(this.manualPartPrice()) || 0);
    const cost = Math.max(0, Number(this.manualPartCost()) || 0);
    const stock = Math.max(1, Number(this.manualPartStock()) || 1);
    this.saving.set(true);

    try {
      const branchIdActual =
        await this.branchService.resolveEffectiveBranchId();
      const newId = crypto.randomUUID();

      const genericProduct: Product = {
        id: newId,
        name: manualName,
        price: price,
        stock: stock,
        cost_price: cost,
        is_active: true,
        is_global: false,
        sku: '',
        barcode: '',
        branch_id: branchIdActual,
        slug: 'manual-' + newId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as Product;

      // Register it in the DB so repair_parts_used can link to it (uuid format & foreign key)
      await this.productService.createProduct(genericProduct);

      this.addPart(genericProduct);
      this.showProductModal.set(false);
      this.searchQuery.set('');
      this.manualPartName.set('');
      this.manualPartPrice.set(0);
      this.manualPartCost.set(0);
      this.manualPartStock.set(1);
    } catch (error) {
      console.error('Error creating manual product:', error);
      this.notificationService.showError(
        'Error al crear el repuesto manual en la base de datos',
      );
    } finally {
      this.saving.set(false);
    }
  }

  updatePartPrice(index: number, newPrice: number | string) {
    const price = Math.max(0, Number(newPrice) || 0);
    this.parts.update((parts) => {
      const updated = [...parts];
      if (updated[index]) {
        updated[index] = { ...updated[index], unit_price_at_time: price };
      }
      return updated;
    });
    this.calculateFinalCost();
  }

  updatePartQuantity(index: number, newQty: number | string) {
    const qty = Math.max(1, Math.floor(Number(newQty) || 1));
    this.parts.update((parts) => {
      const updated = [...parts];
      if (updated[index]) {
        updated[index] = { ...updated[index], quantity: qty };
      }
      return updated;
    });
    this.calculateFinalCost();
  }

  updatePartCost(index: number, newCost: number | string) {
    const cost = Math.max(0, Number(newCost) || 0);
    this.parts.update((parts) => {
      const updated = [...parts];
      if (updated[index]) {
        updated[index] = { ...updated[index], cost_price: cost, cost_at_time: cost };
      }
      return updated;
    });
    this.calculateFinalCost();
  }

  removePart(index: number) {
    this.parts.update((p) => p.filter((_, i) => i !== index));
    this.calculateFinalCost();
  }

  updateFormField(field: string, value: unknown) {
    this.repairForm.get(field)?.setValue(value);
    this.repairForm.get(field)?.markAsDirty();
    if (field === 'technical_labor_cost') this.calculateFinalCost();
  }

  onPartsListChange(
    parts: RepairPart[],
  ) {
    this.parts.set(parts);
    this.calculateFinalCost();
  }

  onLaborCostChange(value: number) {
    this.updateFormField('technical_labor_cost', value);
  }

  calculateFinalCost() {
    const laborCost =
      Number(this.repairForm.get('technical_labor_cost')?.value) || 0;

    // This calculates the parts cost and suggestions, but we do NOT override final_cost or deposit_amount
    // based on parts, as per the user's explicit request.
    const result = this.repairCalculator.calculateFinancials(
      this.parts(),
      laborCost,
    );

    this.parts.set(result.updatedParts);

    // Recalculate final_cost based strictly on estimated_cost + surcharge
    const estimated = Number(this.repairForm.get('estimated_cost')?.value) || 0;
    const surchargePct =
      Number(this.repairForm.get('surcharge_percentage')?.value) || 0;
    const newFinalCost = estimated + (estimated * surchargePct) / 100;

    this.repairForm.patchValue(
      {
        final_cost: newFinalCost,
        spare_part_cost: result.partsCostTotal,
      },
      { emitEvent: false },
    );
  }

  onEstimatedCostChange(value: number) {
    this.repairForm.patchValue({
      estimated_cost: value,
    });
  }

  onFinalCostChange(value: number) {
    this.repairForm.patchValue({
      final_cost: value,
    });
  }

  async loadRepair() {
    if (!this.id) return;
    try {
      const data = await this.repairService.getById(this.id);
      if (data) {
        this.lastSelectedClientName = data.customer_name || '';
        this.repairForm.patchValue({
          customer_id: data.customer_id,
          device_id: data.device_id || '',
          customer_name: data.customer_name,
          customer_phone: data.customer_phone,
          customer_email: data.customer_email || '',
          customer_dni: data.customer_dni || '',
          device_model: data.device_model,
          device_type: data.device_type,
          brand_id: data.brand_id || null,
          imei: data.imei,
          issue_description: data.issue_description,
          current_status_id: data.current_status_id,
          estimated_cost: data.estimated_cost,
          final_cost: data.final_cost,
          technician_notes: data.technician_notes,
          security_pin: data.security_pin,
          security_pattern: data.security_pattern,
          device_passcode: data.device_passcode,
          deposit_amount: data.deposit_amount,
          tracking_code: data.tracking_code,
          repair_number: data.repair_number,
          technical_labor_cost: data.technical_labor_cost,
          technical_report: data.technical_report,
          glass_upsell: data.glass_upsell,
          whatsapp_notifications: data.whatsapp_notifications,
          spare_part_cost: data.spare_part_cost,
          payment_method: data.payment_method || 'efectivo',
          warranty: data.warranty || '',
          supplier_id: data.supplier_id || null,
        });

        if (data.checklist) {
          this.repairForm.get('checklist')?.patchValue(data.checklist);
        }

        if (data.security_pattern) {
          this.activeSecurityTab.set('pattern');
        } else if (data.device_passcode) {
          this.activeSecurityTab.set('passcode');
        } else {
          this.activeSecurityTab.set('pin');
        }

        this.parts.set(data.parts || []);
        this.images.set(data.images || []);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      this.error.set('Error cargando reparación: ' + message);
    }
  }

  syncOfflineRepairs() {
    this.offlineSyncService
      .syncAll()
      .then(() => {
        this.notificationService.showSuccess(
          `¡Órdenes sincronizadas con éxito!`,
        );
      })
      .catch((err) => {
        this.notificationService.showError(`Error al sincronizar.`);
      });
  }

  openNotifyModal() {
    this.shareWhatsApp();
  }

  async save() {
    window.saveCalled = true;
    this.saving.set(true);
    this.error.set(null);

    try {
      // 1. Resolve branch ID only for creation. On update the branch is preserved
      // by AdminRepairService.update() so editing never reassigns the order.
      const isUpdate = !!this.id;
      const branchIdActual = isUpdate
        ? null
        : await this.branchService.resolveEffectiveBranchId();

      if (!isUpdate && !branchIdActual) {
        console.error('❌ [AdminRepairForm] No se detectó sucursal activa');
        const errorMsg =
          'Sucursal no detectada. Selecciona una en el panel superior.';
        this.notificationService.showError('❌ ' + errorMsg);
        this.error.set(errorMsg);
        this.saving.set(false);
        return;
      }

      // 2. Validate form
      if (this.repairForm.invalid) {
        const invalidFields: string[] = [];
        const controls = this.repairForm.controls;
        for (const name in controls) {
          if (controls[name].invalid) {
            invalidFields.push(
              `${name}: ${JSON.stringify(controls[name].errors)}`,
            );
          }
        }
        console.warn(
          '⚠️ [AdminRepairForm] Campos inválidos detected:',
          invalidFields,
        );
        this.repairForm.markAllAsTouched();

        let firstError = 'Por favor, completa los campos obligatorios.';
        const nameControl = this.repairForm.get('customer_name');

        if (nameControl?.invalid) {
          if (nameControl.errors?.['required'])
            firstError = 'El nombre del cliente es obligatorio.';
          else if (nameControl.errors?.['minlength'])
            firstError = `El nombre es demasiado corto (mínimo ${nameControl.errors?.['minlength'].requiredLength} letras).`;
          else firstError = 'Revisa el nombre del cliente.';
        } else if (this.repairForm.get('device_model')?.invalid)
          firstError = 'El modelo del equipo es obligatorio.';
        else if (this.repairForm.get('issue_description')?.invalid)
          firstError = 'La falla es obligatoria.';

        // Scroll to the first invalid element
        setTimeout(() => {
          const firstInvalidElement = document.querySelector(
            'input.ng-invalid, select.ng-invalid, textarea.ng-invalid',
          );
          if (firstInvalidElement) {
            firstInvalidElement.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
            // Add a small shake animation or highlight if needed, or just let the red border do its job
            (firstInvalidElement as HTMLElement).focus();
          }
        }, 100);

        this.notificationService.showError('⚠️ ' + firstError);
        this.saving.set(false);
        return;
      }

      // 3. Prepare payload
      const rawData = this.repairForm.getRawValue();

      // Destructuramos para extraer campos del frontend que no existen en la tabla repairs
      const {
        device_type,
        customer_name,
        customer_email,
        customer_phone,
        customer_dni,
        device_model,
        brand_id,
        imei,
        device_passcode,
        payment_method,
        surcharge_percentage,
        customer_id,
        device_id: formDeviceId,
        ...validFormData
      } = rawData;

      const payload = {
        ...validFormData,
        customer_id: customer_id || undefined,
        device_id: formDeviceId || (this.id ? undefined : null), // Preserved on update, resolved on create
        images: this.images(),
        parts: this.parts(),
        // Branch is assigned once, at creation. Edits must keep the original
        // attribution (a super admin edited orders from other branches before).
        ...(isUpdate ? {} : { branch_id: branchIdActual as string }),
        customer_phone,
        customer_name,
        customer_email,
        customer_dni,
        device_model,
        device_type,
        brand_id,
        imei,
        device_passcode,
        payment_method,
        surcharge_percentage,
      };

      // TSK-02: Dirty Check Frontend - Evitar sobrescribir con fallbacks
      if (this.id && !this.repairForm.get('customer_name')?.dirty) {
        delete payload.customer_name;
      }
      if (this.id && !this.repairForm.get('device_model')?.dirty) {
        delete payload.device_model;
      }

      console.log(
        '📤 [AdminRepairForm] Enviando a servicio...',
        this.id ? 'UPDATE' : 'CREATE',
      );

      const isOffline = !navigator.onLine || window.forceOffline;
      if (!this.id && typeof navigator !== 'undefined' && isOffline) {
        this.offlineSyncService.saveOfflineRepair(payload);
        this.notificationService.showWarning(
          'Guardado localmente. Se sincronizará cuando haya conexión.',
        );
        this.router.navigate(['/admin/repairs']);
        this.saving.set(false);
        return;
      }

      if (this.id) {
        await this.updateRepairUseCase.execute(
          this.id,
          payload as UpdateRepairDto,
        );
        this.notificationService.showSuccess(
          '✅ Reparación actualizada correctamente.',
        );
      } else {
        const createdRepair = await this.repairService.create(
          payload as CreateRepairDto,
        );
        this.notificationService.showSuccess('✅ Orden Creada exitosamente.');

        // Set the tracking code so shareWhatsApp and printOrder can use it
        if (createdRepair && createdRepair.tracking_code) {
          this.repairForm.patchValue({
            tracking_code: createdRepair.tracking_code,
          });
        }

        try {
          await this.printOrder();
        } catch (pdfErr) {
          console.error('Error generando PDF automático:', pdfErr);
        }

        // WhatsApp Auto-Trigger
        if (
          payload.customer_phone &&
          payload.whatsapp_notifications !== false
        ) {
          this.shareWhatsApp();
        }
      }

      console.log(
        '🏁 [AdminRepairForm] Guardado finalizado con éxito. Navegando...',
      );
      await this.supabaseService.clearCache();
      this.router.navigate(['/admin/repairs']);
    } catch (e) {
      console.error('💥 [AdminRepairForm] Error crítico en save():', e);
      const message =
        (e as Error)?.message ||
        (e as any)?.error?.message ||
        (typeof e === 'string'
          ? e
          : 'Error desconocido al procesar la solicitud.');
      this.notificationService.showError('Error al guardar: ' + message);
      this.error.set(message);
    } finally {
      this.saving.set(false);
    }
  }

  async printOrder() {
    try {
      this.notificationService.showInfo('Generando documento PDF...');
      const rawData = this.repairForm.getRawValue();

      let brandName = 'No especificada';
      if (rawData.brand_id) {
        const brand = this.brands().find((b) => b.id === rawData.brand_id);
        if (brand) brandName = brand.name;
      }

      // Need a Repair typed object for the service
      const repairData: Partial<Repair> = {
        ...rawData,
        brand_name: brandName,
        parts: this.parts(),
        images: this.images(),
        id: this.id || 'new',
      };
      await this.repairPdfService.generateOrderPdf(
        repairData as import('../../features/repairs/domain/entities/repair.entity').Repair,
        this.company(),
      );
    } catch (e) {
      console.error('PDF Error:', e);
      const message =
        e instanceof Error ? e.message : 'Error desconocido al generar PDF';
      this.notificationService.showError('Error al generar PDF: ' + message);
    }
  }

  async generateQuote() {
    try {
      this.notificationService.showInfo('Generando presupuesto PDF...');
      const rawData = this.repairForm.getRawValue();

      let brandName = 'No especificada';
      if (rawData.brand_id) {
        const brand = this.brands().find((b) => b.id === rawData.brand_id);
        if (brand) brandName = brand.name;
      }

      const repairData: Partial<Repair> = {
        ...rawData,
        brand_name: brandName,
        parts: this.parts(),
        images: this.images(),
        id: this.id || 'new',
      };
      await this.repairPdfService.generateQuotePdf(
        repairData as import('../../features/repairs/domain/entities/repair.entity').Repair,
        this.company(),
      );
    } catch (e) {
      console.error('PDF Error:', e);
      const message =
        e instanceof Error ? e.message : 'Error desconocido al generar PDF';
      this.notificationService.showError('Error al generar Presupuesto: ' + message);
    }
  }

  printTicketNative() {
    this.repairForm.markAllAsTouched();
    if (!this.repairForm.get('customer_name')?.value || !this.repairForm.get('device_model')?.value) {
      this.notificationService.showWarning('Faltan datos obligatorios para imprimir.');
      return;
    }
    setTimeout(() => {
      window.print();
    }, 100);
  }

  shareWhatsApp() {
    const data = this.repairForm.getRawValue();
    if (!data.customer_phone) {
      this.notificationService.showWarning(
        'El cliente no tiene teléfono cargado.',
      );
      return;
    }
    if (!data.tracking_code) {
      this.notificationService.showWarning(
        'Falta el código de seguimiento. Guardá la orden primero.',
      );
      return;
    }

    const customerName = data.customer_name || 'Cliente';
    let brandName = '';
    if (data.brand_id) {
      const brand = this.brands().find((b) => b.id === data.brand_id);
      if (brand) brandName = brand.name + ' ';
    }
    const device = (brandName + (data.device_model || 'Equipo')).trim();
    const url = this.getTrackingUrl();
    const cost = data.final_cost || data.estimated_cost || 0;
    const statusId = Number(data.current_status_id);

    let message = '';
    const reviewUrl = environment.contact.socialMedia.googleMaps;

    switch (statusId) {
      case RepairStatus.PENDING_DIAGNOSIS:
        message = `*Arecofix - Equipo Recibido*\n\nHola ${customerName}, recibimos tu ${device}. Podés seguir el estado de tu reparación en tiempo real aquí:\n\n${url}\n\n¡Gracias por elegirnos!`;
        break;
      case RepairStatus.SUPPLY_MANAGEMENT:
        message = `*Arecofix - Presupuesto / Repuestos*\n\nHola ${customerName}, tenemos novedades sobre el presupuesto o repuestos para tu ${device}. Podés ver los detalles aquí:\n\n${url}\n\nPor favor comunícate con nosotros para coordinar. ¡Gracias!`;
        break;
      case RepairStatus.IN_PROGRESS:
        message = `*Arecofix - En Reparación*\n\nHola ${customerName}, te informamos que tu ${device} ya se encuentra en servicio técnico. Podés seguir el progreso en tiempo real aquí:\n\n${url}`;
        break;
      case RepairStatus.QUALITY_CONTROL:
        message = `*Arecofix - Control de Calidad*\n\nHola ${customerName}, tu ${device} está siendo evaluado en el control de calidad final. Seguí el estado aquí:\n\n${url}`;
        break;
      case RepairStatus.READY_FOR_PICKUP:
        message = `*Arecofix - ¡Tu equipo está LISTO!*\n\nHola ${customerName}, te avisamos que tu ${device} ya está reparado y listo para retirar. El costo final es de $${cost.toLocaleString('es-AR')}.\n\nTe esperamos en nuestra sucursal. Código de seguimiento: *${data.tracking_code}*\n\nPodés ver la orden completa aquí:\n${url}\n\n¿Qué te pareció nuestro servicio? Déjanos tu reseña: ${reviewUrl}`;
        break;
      case RepairStatus.DELIVERED:
        message = `*Arecofix - ¡Equipo Entregado!*\n\nHola ${customerName}, fue un gusto ayudarte con la reparación de tu ${device}. Si estás conforme con nuestro servicio, nos ayudaría mucho que nos dejes una reseña en Google:\n\n${reviewUrl}\n\n¡Muchas gracias!`;
        break;
      case RepairStatus.CANCELLED:
        message = `*Arecofix - Reparación Cancelada*\n\nHola ${customerName}, te informamos que la orden para tu ${device} fue cancelada. Podés ver los detalles aquí:\n\n${url}`;
        break;
      default:
        message = `Hola ${customerName}, tu ${device} está en reparación. Podés seguir el estado en tiempo real aquí: ${url}`;
        break;
    }

    const whatsappUrl = `https://wa.me/${data.customer_phone}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
  }

  getTrackingUrl(): string {
    const trackingCode = this.repairForm.get('tracking_code')?.value;
    if (!trackingCode) return '';
    return `${window.location.origin}/tracking/${trackingCode}`;
  }

  loadShortcuts() {
    try {
      const stored = localStorage.getItem('arecofix_repair_shortcuts');
      if (stored) {
        this.shortcuts.set(JSON.parse(stored));
      } else {
        const defaults: QuickShortcut[] = [
          { id: '1', name: 'Cambio de Módulo', issue: 'Módulo astillado / Táctil dañado / Display sin imagen', report: 'Se procedió al reemplazo completo del módulo (Display + Táctil). Equipo testeado y funcionando correctamente.' },
          { id: '2', name: 'Cambio de Batería', issue: 'Batería agotada / Se apaga solo / Inflada', report: 'Se reemplazó la batería por una nueva. Test de consumo y carga correctos.' },
          { id: '3', name: 'Pin de Carga', issue: 'No carga / Falso contacto en pin de carga', report: 'Se reemplazó el pin de carga/placa inferior. Carga probada y funcionando en parámetros normales.' }
        ];
        this.shortcuts.set(defaults);
        this.saveShortcuts();
      }
    } catch(e) {
      this.shortcuts.set([]);
    }
  }

  saveShortcuts() {
    localStorage.setItem('arecofix_repair_shortcuts', JSON.stringify(this.shortcuts()));
  }

  selectSuggestedIssue(category: string) {
    const current = (this.repairForm.get('issue_description')?.value || '').trim();
    if (!current) {
      this.repairForm.patchValue({ issue_description: category });
    } else if (!current.toLowerCase().includes(category.toLowerCase())) {
      this.repairForm.patchValue({ issue_description: `${category} - ${current}` });
    }
    this.repairForm.get('issue_description')?.markAsDirty();
  }

  applyShortcut() {
    const id = this.selectedShortcutId();
    if (!id) return;
    const shortcut = this.shortcuts().find(s => s.id === id);
    if (shortcut) {
      this.repairForm.patchValue({
        issue_description: shortcut.issue,
        technician_report: shortcut.report
      });
      this.notificationService.showSuccess(`Atajo "${shortcut.name}" aplicado`);
    }
  }

  addShortcut() {
    const name = prompt('Nombre del nuevo atajo rápido (ej: Cambio glass):');
    if (!name) return;
    const currentForm = this.repairForm.getRawValue();
    const newShortcut: QuickShortcut = {
      id: Date.now().toString(),
      name,
      issue: currentForm.issue_description || '',
      report: currentForm.technician_report || ''
    };
    this.shortcuts.update(s => [...s, newShortcut]);
    this.saveShortcuts();
    this.selectedShortcutId.set(newShortcut.id);
    this.notificationService.showSuccess('Atajo guardado exitosamente');
  }

  editShortcut() {
    const id = this.selectedShortcutId();
    if (!id) {
       this.notificationService.showWarning('Seleccioná un atajo para sobrescribir');
       return;
    }
    const currentForm = this.repairForm.getRawValue();
    this.shortcuts.update(s => s.map(shortcut => {
      if (shortcut.id === id) {
        return {
          ...shortcut,
          issue: currentForm.issue_description || '',
          report: currentForm.technician_report || ''
        };
      }
      return shortcut;
    }));
    this.saveShortcuts();
    this.notificationService.showSuccess('Atajo actualizado con los campos actuales de la orden');
  }

  deleteShortcut() {
    const id = this.selectedShortcutId();
    if (!id) return;
    if (confirm('¿Seguro que querés eliminar este atajo?')) {
      this.shortcuts.update(s => s.filter(shortcut => shortcut.id !== id));
      this.saveShortcuts();
      this.selectedShortcutId.set('');
    }
  }

  ngOnDestroy() {
    if (this.adminLayout) {
      this.adminLayout.isMainMenuOpen.set(true);
    }
  }
}
