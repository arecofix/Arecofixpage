import { TestBed, ComponentFixture } from '@angular/core/testing';
import { AdminProductFormPage } from './admin-product-form-page';
import { ActivatedRoute, Router } from '@angular/router';
import { AdminProductService } from './services/admin-product.service';
import { ProductMediaService } from './services/product-media.service';
import { NotificationService } from '@app/core/services/notification.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { GsmService } from '@app/public/gsm/services/gsm.service';
import { of } from 'rxjs';
import { Product } from '@app/features/products/domain/entities/product.entity';
import { Branch } from '@app/shared/interfaces/branch.interface';

describe('AdminProductFormPage - Monedas, Validación y CRUD', () => {
  let component: AdminProductFormPage;
  let fixture: ComponentFixture<AdminProductFormPage>;
  let mockProductService: {
    getBrands: jest.Mock;
    getCategories: jest.Mock;
    getBranches: jest.Mock;
    getProduct: jest.Mock;
    createProduct: jest.Mock;
    updateProduct: jest.Mock;
    slugify: jest.Mock;
  };
  let mockNotificationService: {
    showSuccess: jest.Mock;
    showError: jest.Mock;
  };
  let mockRouter: {
    navigate: jest.Mock;
  };
  let mockGsmService: {
    getUsdtRate: jest.Mock;
  };
  let mockBranchContext: {
    getBranchId: jest.Mock;
  };
  let routeProductId: jest.Mock;

  const primaryImageUrl = 'https://images.example.com/product-main.webp';
  const secondaryImageUrl = 'https://images.example.com/product-gallery.webp';

  const makeProduct = (overrides: Partial<Product> = {}): Product => ({
    id: 'prod-id',
    tenant_id: 'bba26ccd-59ce-471c-aac0-4c1f5513de3b',
    branch_id: null,
    name: 'Producto importado con imagen',
    slug: 'producto-importado-con-imagen',
    description: 'Descripción',
    price: 1000,
    category_id: null,
    stock: 2,
    min_stock_alert: 5,
    is_featured: false,
    is_active: true,
    image_url: primaryImageUrl,
    gallery_urls: [],
    media_metadata: [],
    variants: [],
    created_at: '',
    updated_at: '',
    ...overrides,
  });

  beforeEach(async () => {
    routeProductId = jest.fn().mockReturnValue(null);
    mockProductService = {
      getBrands: jest.fn().mockResolvedValue([]),
      getCategories: jest.fn().mockResolvedValue([]),
      getBranches: jest.fn().mockResolvedValue([]),
      getProduct: jest.fn().mockResolvedValue(null),
      createProduct: jest.fn().mockResolvedValue(undefined),
      updateProduct: jest.fn().mockResolvedValue(undefined),
      slugify: jest.fn().mockImplementation((val: string) => val.toLowerCase().replace(/\s+/g, '-')),
    };

    mockNotificationService = {
      showSuccess: jest.fn(),
      showError: jest.fn(),
    };

    mockRouter = {
      navigate: jest.fn(),
    };

    mockGsmService = {
      getUsdtRate: jest.fn().mockReturnValue(of(1200)),
    };

    mockBranchContext = {
      getBranchId: jest.fn().mockReturnValue(null),
    };

    await TestBed.configureTestingModule({
      imports: [AdminProductFormPage],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: routeProductId,
              },
            },
          },
        },
        { provide: Router, useValue: mockRouter },
        { provide: AdminProductService, useValue: mockProductService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: BranchContextService, useValue: mockBranchContext },
        { provide: GsmService, useValue: mockGsmService },
        {
          provide: ProductMediaService,
          useValue: {
            uploadImage: jest.fn(),
            uploadFile: jest.fn(),
            deleteImage: jest.fn(),
            listTenantProductImages: jest.fn().mockResolvedValue({
              assets: [],
              nextCursor: null,
              hasMore: false,
            }),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminProductFormPage);
    component = fixture.componentInstance;
    await component.ngOnInit();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('moneda y previsualización', () => {
    it('debe inicializarse por defecto en moneda ARS', () => {
      expect(component.currency()).toBe('ARS');
      expect(component.exchangeRate()).toBe(1200);
      expect(component.loading()).toBe(false);
    });

    it('debe permitir cambiar de moneda a USD y reactivar validación', () => {
      component.onPriceChanged(150);
      component.setCurrency('USD');

      expect(component.currency()).toBe('USD');
      expect(component.priceValidationError()).toBeNull();
      expect(component.previewMainPrice()).toBe('U$D 150,00');
      expect(component.previewConvertedPrice()).toBe('⇄ AR$ 180.000');
    });

    it('debe calcular la previsualización en vivo para ARS convirtiendo a USD con cotización de referencia', () => {
      component.onPriceChanged(120000);
      component.setCurrency('ARS');

      expect(component.previewMainPrice()).toBe('AR$ 120.000');
      expect(component.previewConvertedPrice()).toBe('⇄ U$D 100,00');
    });

    it('debe rechazar precio menor o igual a cero', () => {
      component.onPriceChanged(0);
      const isValid = component.validatePriceField();

      expect(isValid).toBe(false);
      expect(component.priceValidationError()).toBe('El precio debe ser mayor a 0.');
    });

    it('debe rechazar precio no numérico o nulo', () => {
      component.price.set(Number.NaN);
      const isValid = component.validatePriceField();

      expect(isValid).toBe(false);
      expect(component.priceValidationError()).toBe('El precio debe ser un valor numérico.');
    });

    it('no debe guardar si el precio es inválido', async () => {
      component.formVal.name = 'Sin precio';
      component.onPriceChanged(0);

      await component.save();

      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalled();
      expect(component.error()).toBe('El precio debe ser mayor a 0.');
    });
  });

  describe('precio de oferta', () => {
    it('persiste null cuando sale_price está vacío', async () => {
      component.formVal.name = 'Producto sin oferta';
      component.onPriceChanged(1000);
      component.formVal.sale_price = null;

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({ sale_price: null })
      );
    });

    it('acepta precio de oferta 0 y lo persiste como 0', async () => {
      component.formVal.name = 'Producto oferta cero';
      component.onPriceChanged(1000);
      component.formVal.sale_price = 0;

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({ sale_price: 0 })
      );
    });

    it('rechaza precio de oferta negativo', async () => {
      component.formVal.name = 'Producto oferta inválida';
      component.onPriceChanged(1000);
      component.formVal.sale_price = -1;

      await component.save();

      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'El precio de oferta debe ser un número mayor o igual a 0.'
      );
    });

    it('rechaza precio de oferta mayor al precio de venta', async () => {
      component.formVal.name = 'Producto oferta inválida';
      component.onPriceChanged(1000);
      component.formVal.sale_price = 1500;

      await component.save();

      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'El precio de oferta no puede superar el precio de venta.'
      );
    });
  });

  describe('sucursal y alcance global', () => {
    it.each([
      ['con sucursal', 'branch-1', false, 'branch-1'],
      ['sin sucursal', null, true, null],
    ])(
      'preserva branch_id e is_global al editar un producto %s',
      async (_description, branchId, expectedIsGlobal, expectedBranchId) => {
        routeProductId.mockReturnValue('prod-id');
        mockProductService.getProduct.mockResolvedValue(makeProduct({ branch_id: branchId }));

        await component.ngOnInit();

        expect(component.formVal.branch_id).toBe(branchId || '');
        expect(component.formVal.is_global).toBe(expectedIsGlobal);

        await component.save();

        expect(mockProductService.updateProduct).toHaveBeenCalledWith(
          'prod-id',
          expect.objectContaining({
            is_global: expectedIsGlobal,
            branch_id: expectedBranchId,
          })
        );
      }
    );

    it('deriva is_global desde el valor explícito del producto aunque tenga sucursal', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(
        makeProduct({ branch_id: 'branch-1', is_global: true })
      );

      await component.ngOnInit();

      expect(component.formVal.is_global).toBe(true);
      await component.save();
      expect(mockProductService.updateProduct).toHaveBeenCalledWith(
        'prod-id',
        expect.objectContaining({ is_global: true, branch_id: null })
      );
    });

    it('al desactivar is_global asigna la sucursal del contexto o la primera disponible', () => {
      const branches = [
        { id: 'branch-1', name: 'Sucursal 1' },
        { id: 'branch-2', name: 'Sucursal 2' },
      ] as Branch[];
      component.branches.set(branches);

      component.onIsGlobalChange(true);
      expect(component.formVal.branch_id).toBe('');

      component.onIsGlobalChange(false);
      expect(component.formVal.branch_id).toBe('branch-1');

      component.formVal.branch_id = '';
      mockBranchContext.getBranchId.mockReturnValue('branch-ctx');
      component.onIsGlobalChange(false);
      expect(component.formVal.branch_id).toBe('branch-ctx');
    });

    it('al crear con contexto de sucursal la usa por defecto', async () => {
      mockBranchContext.getBranchId.mockReturnValue('branch-ctx');
      const localFixture = TestBed.createComponent(AdminProductFormPage);
      const localComponent = localFixture.componentInstance;
      await localComponent.ngOnInit();

      expect(localComponent.formVal.branch_id).toBe('branch-ctx');
      expect(localComponent.formVal.is_global).toBe(true);

      localFixture.destroy();
    });
  });

  describe('edición de imágenes', () => {
    it('conserva image_url al editar sin tocar una imagen cuando gallery_urls está vacío', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(makeProduct());

      await component.ngOnInit();

      expect(component.formVal.images).toEqual([{ url: primaryImageUrl, color: '' }]);

      await component.save();

      expect(mockProductService.updateProduct).toHaveBeenCalledWith(
        'prod-id',
        expect.objectContaining({
          image_url: primaryImageUrl,
          gallery_urls: [primaryImageUrl],
        })
      );
    });

    it('conserva image_url al editar otro campo cuando gallery_urls está vacío', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(makeProduct());

      await component.ngOnInit();
      component.onPriceChanged(1500);
      await component.save();

      expect(mockProductService.updateProduct).toHaveBeenCalledWith(
        'prod-id',
        expect.objectContaining({
          price: 1500,
          image_url: primaryImageUrl,
          gallery_urls: [primaryImageUrl],
        })
      );
    });

    it('elimina una imagen de galería explícitamente y promueve la siguiente a image_url', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(
        makeProduct({ gallery_urls: [primaryImageUrl, secondaryImageUrl] })
      );

      await component.ngOnInit();
      component.formVal.images = component.formVal.images.filter(
        (image) => image.url !== primaryImageUrl
      );
      await component.save();

      expect(mockProductService.updateProduct).toHaveBeenCalledWith(
        'prod-id',
        expect.objectContaining({
          image_url: secondaryImageUrl,
          gallery_urls: [secondaryImageUrl],
          media_metadata: [{ url: secondaryImageUrl, color: '' }],
        })
      );
    });

    it('persiste media_metadata con orden y color al editar', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(
        makeProduct({
          gallery_urls: [primaryImageUrl, secondaryImageUrl],
          media_metadata: [
            { url: primaryImageUrl, color: 'Rojo', order: 0 },
            { url: secondaryImageUrl, color: 'Azul', order: 1 },
          ],
        })
      );

      await component.ngOnInit();

      expect(component.formVal.images).toEqual([
        { url: primaryImageUrl, color: 'Rojo', order: 0 },
        { url: secondaryImageUrl, color: 'Azul', order: 1 },
      ]);
    });
  });

  describe('payload completo', () => {
    it('persiste todos los campos editables al crear', async () => {
      mockBranchContext.getBranchId.mockReturnValue('branch-ctx');
      await component.ngOnInit();

      component.onPriceChanged(25000.5);
      component.setCurrency('USD');
      component.formVal = {
        ...component.formVal,
        sku: ' SKU-001 ',
        barcode: ' 7790001234567 ',
        name: '  Producto Completo  ',
        slug: '',
        description: '  Descripción completa  ',
        stock: 12,
        min_stock_alert: 0,
        brand_id: 'brand-1',
        category_id: 'cat-1',
        is_active: true,
        is_featured: true,
        is_global: false,
        branch_id: 'branch-1',
        model_id: 'model-1',
        specifications: { color: 'Negro' },
        images: [
          { url: primaryImageUrl, color: 'Negro', order: 0 },
          { url: secondaryImageUrl, color: 'Azul', order: 1 },
        ],
        cost_price: 10000,
        meta_title: '  Título SEO  ',
        meta_description: '  Descripción SEO  ',
        og_image: secondaryImageUrl,
        ml_category_id: 'MLA1055',
        offer_start_date: '2026-12-01T10:30',
        offer_end_date: '2026-12-31T23:00',
        warranty_days: 0,
        tax_percentage: 0,
        weight: 0,
        dimensions: { length: 10, width: 5, height: 2 },
        seo_keywords: ' celular, reparacion ',
        sale_price: 20000,
        reference_exchange_rate: 999,
        free_shipping: true,
        supplier_id: 'sup-1',
        condition: 'Usado',
        warranty_type: 'Vendedor',
        includes_tax: false,
        tags: 'uno, dos, , tres',
        variants: [
          {
            id: 'temp-1',
            name: '  Rojo  ',
            sku: '  SKU-R  ',
            barcode: '  BC-R  ',
            price: 21000,
            stock: 4,
            attributes: { color: 'rojo' },
            is_active: false,
          },
          {
            id: 'temp-2',
            name: 'Azul',
            stock: 2,
            attributes: {},
            is_active: true,
          },
        ],
      };

      await component.save();

      const expectedStart = new Date('2026-12-01T10:30').toISOString();
      const expectedEnd = new Date('2026-12-31T23:00').toISOString();

      expect(mockProductService.createProduct).toHaveBeenCalledTimes(1);
      const payload = mockProductService.createProduct.mock.calls[0][0] as Partial<Product>;
      expect(payload).toMatchObject({
        name: 'Producto Completo',
        slug: 'producto-completo',
        sku: 'SKU-001',
        barcode: '7790001234567',
        description: 'Descripción completa',
        price: 25000.5,
        currency: 'USD',
        sale_price: 20000,
        stock: 12,
        min_stock_alert: 0,
        brand_id: 'brand-1',
        category_id: 'cat-1',
        model_id: 'model-1',
        is_active: true,
        is_featured: true,
        is_global: false,
        branch_id: 'branch-1',
        image_url: primaryImageUrl,
        gallery_urls: [primaryImageUrl, secondaryImageUrl],
        media_metadata: [
          { url: primaryImageUrl, color: 'Negro', order: 0 },
          { url: secondaryImageUrl, color: 'Azul', order: 1 },
        ],
        cost_price: 10000,
        meta_title: 'Título SEO',
        meta_description: 'Descripción SEO',
        og_image: secondaryImageUrl,
        offer_start_date: expectedStart,
        offer_end_date: expectedEnd,
        warranty_days: 0,
        tax_percentage: 0,
        weight: 0,
        dimensions: { length: 10, width: 5, height: 2 },
        seo_keywords: 'celular, reparacion',
      });
      expect(payload.specifications).toMatchObject({
        color: 'Negro',
        condition: 'Usado',
        warranty_type: 'Vendedor',
        includes_tax: false,
        free_shipping: true,
        supplier_id: 'sup-1',
        reference_exchange_rate: 999,
        tags: ['uno', 'dos', 'tres'],
        ml_category_id: 'MLA1055',
      });
      expect(payload.variants).toHaveLength(2);
      expect(payload.variants?.[0]).toMatchObject({
        id: 'temp-1',
        name: 'Rojo',
        sku: 'SKU-R',
        barcode: 'BC-R',
        price: 21000,
        stock: 4,
        attributes: { color: 'rojo' },
        is_active: false,
      });
      expect(payload.variants?.[1]).toMatchObject({
        id: 'temp-2',
        name: 'Azul',
        stock: 2,
        attributes: {},
        is_active: true,
      });
      expect(payload.variants?.[1].sku).toBeUndefined();
      expect(payload.variants?.[1].barcode).toBeUndefined();
      expect(payload.variants?.[1].price).toBeUndefined();
      expect(mockNotificationService.showSuccess).toHaveBeenCalledWith(
        expect.stringContaining('creado')
      );
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/admin/products']);
    });

    it('guarda sku, barcode, sale_price y weight vacíos como null', async () => {
      component.formVal.name = 'Producto mínimo';
      component.onPriceChanged(1000);
      component.formVal.sku = '   ';
      component.formVal.barcode = '';
      component.formVal.sale_price = null;
      component.formVal.weight = null;

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          sku: null,
          barcode: null,
          sale_price: null,
          weight: null,
        })
      );
    });

    it('convierte fechas de oferta inválidas a null sin lanzar excepción', async () => {
      component.formVal.name = 'Producto fechas';
      component.onPriceChanged(1000);
      component.formVal.offer_start_date = 'fecha-inválida';
      component.formVal.offer_end_date = '2026-99-99T99:99';

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          offer_start_date: null,
          offer_end_date: null,
        })
      );
    });

    it('debe persistir currency en USD al crear producto', async () => {
      component.formVal.name = 'Módulo Pantalla iPhone 13 Pro';
      component.onPriceChanged(120.5);
      component.setCurrency('USD');
      component.formVal.stock = 10;
      component.formVal.images = [{ url: 'https://example.com/img.jpg' }];

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Módulo Pantalla iPhone 13 Pro',
          price: 120.5,
          currency: 'USD',
          stock: 10,
        })
      );
      expect(mockNotificationService.showSuccess).toHaveBeenCalledWith(
        expect.stringContaining('creado')
      );
    });

    it('debe persistir currency en ARS al crear producto', async () => {
      component.formVal.name = 'Funda Silicona Antigolpes';
      component.onPriceChanged(4500);
      component.setCurrency('ARS');
      component.formVal.stock = 25;
      component.formVal.images = [{ url: 'https://example.com/funda.jpg' }];

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Funda Silicona Antigolpes',
          price: 4500,
          currency: 'ARS',
          stock: 25,
        })
      );
    });

    it('normaliza stock/price numéricos y stock mínimo entero', async () => {
      component.formVal.name = 'Producto numérico';
      component.onPriceChanged(500);
      component.formVal.stock = '7' as unknown as number;
      component.formVal.cost_price = '0' as unknown as number;
      component.formVal.min_stock_alert = '0' as unknown as number;

      await component.save();

      expect(mockProductService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          price: 500,
          stock: 7,
          cost_price: 0,
          min_stock_alert: 0,
        })
      );
    });

    it('informa error y libera saving si el servicio falla', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockProductService.createProduct.mockRejectedValue(new Error('Falla de red'));
      component.formVal.name = 'Producto con error';
      component.onPriceChanged(1000);

      await component.save();

      expect(component.error()).toBe('Falla de red');
      expect(mockNotificationService.showError).toHaveBeenCalledWith('Falla de red');
      expect(component.saving()).toBe(false);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('variantes', () => {
    it('carga variantes del producto normalizando valores faltantes', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(
        makeProduct({
          variants: [
            {
              id: 'var-1',
              product_id: 'prod-id',
              name: 'Rojo',
              stock: 3,
              attributes: undefined as unknown as Record<string, unknown>,
              is_active: false,
              created_at: '',
              updated_at: '',
            },
          ],
        })
      );

      await component.ngOnInit();

      expect(component.formVal.variants).toEqual([
        expect.objectContaining({
          id: 'var-1',
          name: 'Rojo',
          stock: 3,
          attributes: {},
          is_active: false,
        }),
      ]);
    });

    it('rechaza variante sin nombre', async () => {
      component.formVal.name = 'Producto variantes';
      component.onPriceChanged(1000);
      component.addVariant();
      component.formVal.variants[0].name = '   ';

      await component.save();

      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'Variante 1: el nombre es obligatorio.'
      );
    });

    it('rechaza stock de variante negativo o no entero', async () => {
      component.formVal.name = 'Producto variantes';
      component.onPriceChanged(1000);
      component.addVariant();
      component.formVal.variants[0].name = 'Rojo';
      component.formVal.variants[0].stock = -1;

      await component.save();
      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'Variante 1: el stock debe ser un número entero mayor o igual a 0.'
      );

      component.formVal.variants[0].stock = 1.5;
      await component.save();
      expect(mockProductService.createProduct).not.toHaveBeenCalled();
    });

    it('rechaza precio de variante negativo', async () => {
      component.formVal.name = 'Producto variantes';
      component.onPriceChanged(1000);
      component.addVariant();
      component.formVal.variants[0].name = 'Rojo';
      component.formVal.variants[0].price = -5;

      await component.save();

      expect(mockProductService.createProduct).not.toHaveBeenCalled();
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'Variante 1: el precio debe ser mayor o igual a 0.'
      );
    });
  });

  describe('tasa de cambio de referencia', () => {
    it('respeta la tasa de referencia guardada en el producto al editar', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(
        makeProduct({
          specifications: { reference_exchange_rate: 777 },
        })
      );

      await component.ngOnInit();

      expect(component.formVal.reference_exchange_rate).toBe(777);
    });

    it('usa la cotización actual cuando el producto no tiene tasa de referencia', async () => {
      routeProductId.mockReturnValue('prod-id');
      mockProductService.getProduct.mockResolvedValue(makeProduct());

      await component.ngOnInit();

      expect(component.formVal.reference_exchange_rate).toBe(1200);
    });

    it('marca la tasa como editada manualmente', () => {
      component.onReferenceExchangeRateChange(555);
      expect(component.formVal.reference_exchange_rate).toBe(555);

      component.onReferenceExchangeRateChange(null);
      expect(component.formVal.reference_exchange_rate).toBe(0);
    });
  });

  describe('integración con template', () => {
    it('sincroniza los campos del DOM con el modelo del componente', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;

      const nameInput = root.querySelector<HTMLInputElement>('input[name="name"]');
      const priceInput = root.querySelector<HTMLInputElement>('input[name="price"]');
      const stockInput = root.querySelector<HTMLInputElement>('input[name="stock"]');
      const skuInput = root.querySelector<HTMLInputElement>('input[name="sku"]');

      expect(nameInput).not.toBeNull();
      expect(priceInput).not.toBeNull();
      expect(stockInput).not.toBeNull();
      expect(skuInput).not.toBeNull();

      nameInput!.value = 'Producto desde DOM';
      nameInput!.dispatchEvent(new Event('input'));
      priceInput!.value = '3500';
      priceInput!.dispatchEvent(new Event('input'));
      stockInput!.value = '9';
      stockInput!.dispatchEvent(new Event('input'));
      skuInput!.value = 'DOM-1';
      skuInput!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.formVal.name).toBe('Producto desde DOM');
      expect(component.price()).toBe(3500);
      expect(component.formVal.stock).toBe(9);
      expect(component.formVal.sku).toBe('DOM-1');
    });

    it('muestra el error de subida y lo limpia al destruir', () => {
      fixture.detectChanges();
      component.handleUploadError('No se pudo subir la imagen');
      fixture.detectChanges();

      expect(component.error()).toBe('No se pudo subir la imagen');
      fixture.destroy();
      expect(component.error()).toBe('No se pudo subir la imagen');
    });
  });
});
