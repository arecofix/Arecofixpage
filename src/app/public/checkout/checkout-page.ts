import {
  Component,
  DestroyRef,
  inject,
  signal,
  computed,
  effect,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  ElementRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule, isPlatformBrowser } from '@angular/common';

import { CartService } from '@app/shared/services/cart.service';
import { OrderService } from '@app/features/orders/application/services/order.service';
import {
  PaymentService,
  PaymentTicket,
} from '@app/features/orders/application/services/payment.service';
import { AuthService } from '@app/core/services/auth.service';
import {
  Order,
  OrderItem,
} from '@app/features/orders/domain/entities/order.entity';
import { NotificationService } from '@app/core/services/notification.service';
import { ContactService } from '@app/core/services/contact.service';
import { ProductService } from '@app/public/products/services/product.service';
import { ProfileService } from '@app/core/services/profile.service';
import { BranchService } from '@app/core/services/branch.service';
import {
  ShippingService,
  ShippingQuote,
} from '@app/features/orders/application/services/shipping.service';
import { MercadoPagoService } from '@app/features/orders/application/services/mercadopago.service';
import { ValidateStockUseCase } from '@app/features/orders/application/use-cases/validate-stock.use-case';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';
import { Product } from '@app/features/products/domain/entities/product.entity';
import { firstValueFrom, debounceTime, distinctUntilChanged } from 'rxjs';
import { HydrationPreserveDirective } from '@app/shared/directives/hydration-preserve.directive';

type CheckoutStep =
  | 'form'
  | 'payment_method'
  | 'pending_payment'
  | 'awaiting_verification'
  | 'paid'
  | 'payment_failure'
  | 'payment_pending'
  | 'mp_redirect';
type PaymentMethodChoice = 'digital' | 'cash' | 'credit_card';
type ShippingMethodChoice = 'delivery' | 'pickup';

type AppliedCoupon = {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
};

type AddressSuggestion = {
  placeId: string;
  description: string;
  mainText?: string;
  secondaryText?: string;
};

@Component({
  selector: 'app-checkout-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    CommonModule,
    HydrationPreserveDirective,
  ],
  templateUrl: './checkout-page.html',
  changeDetection: ChangeDetectionStrategy.Default,
  styleUrl: './checkout-page.css',
})
export class CheckoutPage implements OnInit, OnDestroy {
  // ── Inyecciones ────────────────────────────────────────
  cdr = inject(ChangeDetectorRef, { optional: true });
  cartService = inject(CartService);
  orderService = inject(OrderService);
  paymentService = inject(PaymentService);
  authService = inject(AuthService);
  contactService = inject(ContactService);
  productService = inject(ProductService);
  profileService = inject(ProfileService);
  fb = inject(FormBuilder);
  router = inject(Router);
  route = inject(ActivatedRoute);
  notificationService = inject(NotificationService);
  branchService = inject(BranchService);
  shippingService = inject(ShippingService);
  mercadopagoService = inject(MercadoPagoService);
  validateStockUseCase = inject(ValidateStockUseCase);

  private platformId = inject(PLATFORM_ID);
  private destroyRef = inject(DestroyRef);

  // ── Form ───────────────────────────────────────────────
  // NOTA: `name` y `phone` se mantienen en el form para compatibilidad
  // con el backend/contacto, pero visualmente van minimizados.
  checkoutForm: FormGroup = this.fb.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    phone: [''],
    address: this.fb.group({
      street: ['', [Validators.required]],
      number: ['', [Validators.required]],
      city: ['Marcos Paz', [Validators.required]],
      neighborhood: [''],
      postal_code: ['', [Validators.required, Validators.pattern('^[0-9]{4}$')]],
    }),
    notes: [''],
  });

  // ── UI State ────────────────────────────────────────────
  step = signal<CheckoutStep>('form');
  isProcessing = signal(false);
  selectedMethod = signal<PaymentMethodChoice | null>(null);
  currentOrder = signal<Order | null>(null);
  paymentTicket = signal<PaymentTicket | null>(null);
  proofFile = signal<File | null>(null);
  proofPreviewUrl = signal<string | null>(null);
  shippingQuote = signal<ShippingQuote | null>(null);
  isCalculatingShipping = signal<boolean>(false);
  mpPaymentUrl = signal<string | null>(null);
  mpPaymentId = signal<string | null>(null);
  mpStatus = signal<string | null>(null);
  mpOrderId = signal<string | null>(null);

  // Cross-selling
  recommendedProducts = signal<Product[]>([]);

  // ── NUEVO: UI del rediseño ─────────────────────────────
  couponExpanded = signal(false);
  notesExpanded = signal(false);
  addressExpanded = signal(true);
  selectedShippingMethod = signal<ShippingMethodChoice>('delivery');

  // Autocomplete (hook listo — conectar Google Places o Mapbox)
  addressQuery = signal<string>('');
  addressSuggestions = signal<AddressSuggestion[]>([]);
  addressSearching = signal(false);

  // ── Points ─────────────────────────────────────────────
  availablePoints = signal<number>(0);
  usePoints = signal<boolean>(false);
  pointsDiscountValue = computed(() => {
    if (this.usePoints()) {
      const maxDiscount = this.cartService.totalPrice();
      return Math.min(this.availablePoints(), maxDiscount);
    }
    return 0;
  });

  // ── Coupon ─────────────────────────────────────────────
  private readonly DEMO_COUPONS: Record<
    string,
    { type: 'percent' | 'fixed'; value: number }
  > = {
      DESCUENTO10: { type: 'percent', value: 10 },
      BIENVENIDO: { type: 'fixed', value: 500 },
    };
  appliedCoupon = signal<AppliedCoupon | null>(null);
  couponDiscount = computed(() => {
    const c = this.appliedCoupon();
    if (!c) return 0;
    const base = this.cartService.totalPrice();
    const amount =
      c.type === 'percent' ? base * (c.value / 100) : c.value;
    return Math.max(0, Math.min(amount, base));
  });

  // ── Envío aplicado (retiro = 0) ────────────────────────
  effectiveShippingCost = computed(() =>
    this.selectedShippingMethod() === 'pickup'
      ? 0
      : this.shippingQuote()?.cost ?? 0,
  );

  // ── Total mostrado en UI (nunca negativo) ─────────────
  displayTotal = computed(() =>
    Math.max(
      0,
      this.cartService.totalPrice() +
      this.effectiveShippingCost() -
      this.couponDiscount() -
      this.pointsDiscountValue(),
    ),
  );

  // ── Reservation countdown (interno, ya no visible) ─────
  reservationSeconds = signal(900);
  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  countdownExpired = computed(() => this.reservationSeconds() <= 0);
  countdownDisplay = computed(() => {
    const s = this.reservationSeconds();
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  });
  countdownPct = computed(() => (this.reservationSeconds() / 900) * 100);

  // ── Barcode estático ───────────────────────────────────
  readonly barcodeBars = Array.from({ length: 30 }, (_, i) => i + 1);

  // ── Signals del PaymentService ─────────────────────────
  orderStatus = computed(() => this.paymentService.orderStatus());
  isUploadingProof = computed(() => this.paymentService.isUploadingProof());

  // ── Foco entre steps (a11y) ────────────────────────────
  stepHeading = viewChild<ElementRef<HTMLElement>>('stepHeading');

  constructor() {
    effect(() => {
      const _step = this.step();
      queueMicrotask(() => this.stepHeading()?.nativeElement.focus());
    });

    // Cuando cambia la dirección a pickup, limpiamos el quote para
    // que el total no sume un envío que no corresponde.
    effect(() => {
      if (this.selectedShippingMethod() === 'pickup') {
        this.isCalculatingShipping.set(false);
      }
    });
  }

  // ─────────────────────────────────────────────────────────
  // Lifecycle
  // ─────────────────────────────────────────────────────────
  ngOnInit(): void {
    // Mercado Pago return query params
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const status = params['status'] || params['collection_status'];
        const paymentId = params['payment_id'] || params['collection_id'];
        const orderId = params['external_reference'] || params['order_id'];

        if (status) {
          this.mpPaymentId.set(paymentId ? String(paymentId) : null);
          this.mpStatus.set(String(status));
          this.mpOrderId.set(orderId ? String(orderId) : null);

          if (status === 'approved') {
            this.cartService.clearCart();
            this.step.set('paid');
            this.notificationService.showSuccess(
              '¡Pago confirmado con éxito por Mercado Pago!',
            );
          } else if (
            status === 'rejected' ||
            status === 'failure' ||
            status === 'cancelled'
          ) {
            this.step.set('payment_failure');
            this.notificationService.showError(
              'El pago fue rechazado o cancelado.',
            );
          } else if (status === 'pending' || status === 'in_process') {
            this.cartService.clearCart();
            this.step.set('payment_pending');
            this.notificationService.showInfo(
              'Tu pago está pendiente de acreditación.',
            );
          }
        }
      });

    // Pre-fill si el usuario está logueado
    const user = this.authService.getCurrentUser();
    if (user?.email) {
      this.checkoutForm.patchValue({ email: user.email });
      this.profileService.getProfile(user.id).then((profile) => {
        if (profile?.points) this.availablePoints.set(profile.points);
      });
    }

    // Shipping por CP
    this.checkoutForm
      .get('address.postal_code')
      ?.valueChanges.pipe(
        debounceTime(800),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((cp) => {
        if (cp && cp.length === 4) this.calculateShipping(cp);
        else this.shippingQuote.set(null);
      });

    const initialCp = this.checkoutForm.get('address.postal_code')?.value;
    if (initialCp && initialCp.length === 4) this.calculateShipping(initialCp);

    // Cross-selling
    this.productService
      .getData({ _page: 1 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        const inCartIds = this.cartService.cartItems().map((i) => i.product.id);
        const suggestions = (res.data || [])
          .filter((p) => !inCartIds.includes(p.id))
          .slice(0, 3);
        this.recommendedProducts.set(suggestions as unknown as Product[]);
      });
  }

  ngOnDestroy(): void {
    this._stopCountdown();
    this.paymentService.stopPolling();
  }

  // ─────────────────────────────────────────────────────────
  // Helpers de template
  // ─────────────────────────────────────────────────────────
  showError(path: string): boolean {
    const ctrl = this.checkoutForm.get(path);
    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty);
  }

  async copyToClipboard(
    text: string,
    btn: EventTarget | null,
  ): Promise<void> {
    const el = btn as HTMLElement | null;
    if (!el) return;
    try {
      await navigator.clipboard.writeText(text);
      const prev = el.innerHTML;
      el.innerHTML = '<i class="fas fa-check"></i> Copiado';
      setTimeout(() => (el.innerHTML = prev), 1500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  // ─────────────────────────────────────────────────────────
  // Navegación entre steps
  // ─────────────────────────────────────────────────────────
  goBackToForm(): void {
    this.selectedMethod.set(null);
    this._stopCountdown();
    this.step.set('form');
  }

  retryPayment(): void {
    this.selectedMethod.set(null);
    this.step.set('payment_method');
    if (this.countdownExpired()) this._startCountdown();
    this.cdr?.detectChanges();
  }

  async goToPaymentMethod(): Promise<void> {
    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      this.notificationService.showError(
        'Por favor, completá los campos requeridos.',
      );
      return;
    }
    if (this.cartService.cartItems().length === 0) {
      this.notificationService.showError('Tu carrito está vacío.');
      return;
    }
    this.step.set('payment_method');
    this._startCountdown();
  }

  // ─────────────────────────────────────────────────────────
  // Rediseño: acordeones
  // ─────────────────────────────────────────────────────────
  toggleCoupon(): void {
    this.couponExpanded.set(!this.couponExpanded());
  }
  toggleNotes(): void {
    this.notesExpanded.set(!this.notesExpanded());
  }
  toggleAddress(): void {
    this.addressExpanded.set(!this.addressExpanded());
  }

  // ─────────────────────────────────────────────────────────
  // Rediseño: envío
  // ─────────────────────────────────────────────────────────
  selectShippingMethod(method: ShippingMethodChoice): void {
    this.selectedShippingMethod.set(method);
    if (method === 'pickup') {
      this.isCalculatingShipping.set(false);
    } else {
      const cp = this.checkoutForm.get('address.postal_code')?.value;
      if (cp && cp.length === 4) this.calculateShipping(cp);
    }
  }

  // ─────────────────────────────────────────────────────────
  // Rediseño: autocomplete de dirección (hook listo)
  // ─────────────────────────────────────────────────────────
  onAddressInput(value: string): void {
    this.addressQuery.set(value);
    // TODO: conectar Google Places / Mapbox / Nominatim
    // Ejemplo con Google Places:
    //   this.placesService.getPredictions(value).subscribe(list =>
    //     this.addressSuggestions.set(list));
    if (value.length < 3) {
      this.addressSuggestions.set([]);
      return;
    }
    // Placeholder: el consumidor integra el servicio real
  }

  onAddressSelected(suggestion: AddressSuggestion): void {
    // TODO: parsear `suggestion` con el servicio real y hacer
    //   this.checkoutForm.get('address')?.patchValue({ street, number, city, postal_code });
    this.addressQuery.set(suggestion.description);
    this.addressSuggestions.set([]);
    this.addressExpanded.set(true);
  }

  openManualAddress(): void {
    this.addressExpanded.set(true);
  }

  // ─────────────────────────────────────────────────────────
  // Puntos y cupón
  // ─────────────────────────────────────────────────────────
  toggleUsePoints(): void {
    if (this.availablePoints() > 0) {
      this.usePoints.set(!this.usePoints());
    }
  }

  applyCoupon(code: string): void {
    const trimmed = (code || '').trim().toUpperCase();
    if (!trimmed) return;

    const def = this.DEMO_COUPONS[trimmed];
    if (!def) {
      this.appliedCoupon.set(null);
      this.notificationService.showError('Cupón inválido o expirado.');
      return;
    }
    this.appliedCoupon.set({ code: trimmed, ...def });
    this.notificationService.showSuccess(`Cupón "${trimmed}" aplicado.`);
  }

  removeCoupon(): void {
    this.appliedCoupon.set(null);
    this.notificationService.showInfo('Cupón removido.');
  }

  // ─────────────────────────────────────────────────────────
  // Selección de método
  // ─────────────────────────────────────────────────────────
  selectMethod(method: PaymentMethodChoice): void {
    this.selectedMethod.set(method);
  }

  // ─────────────────────────────────────────────────────────
  // Cross-selling
  // ─────────────────────────────────────────────────────────
  addRecommendedToCart(product: Product) {
    this.cartService.addToCart(product);
    this.notificationService.showSuccess(
      `${product.name} agregado al pedido.`,
    );
    this.recommendedProducts.update((list) =>
      list.filter((p) => p.id !== product.id),
    );
  }

  // ─────────────────────────────────────────────────────────
  // Shipping
  // ─────────────────────────────────────────────────────────
  private calculateShipping(cp: string) {
    this.isCalculatingShipping.set(true);
    const cartTotal = this.cartService.totalPrice();
    this.shippingService
      .calculateShipping(cp, cartTotal)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (quote) => {
          this.shippingQuote.set(quote);
          this.isCalculatingShipping.set(false);
        },
        error: () => {
          this.shippingQuote.set(null);
          this.isCalculatingShipping.set(false);
        },
      });
  }

  // ─────────────────────────────────────────────────────────
  // Crear orden + derivar al flujo de pago elegido
  // ─────────────────────────────────────────────────────────
  async placeOrder(): Promise<void> {
    if (this.isProcessing()) return;

    const method = this.selectedMethod();
    if (!method) {
      this.notificationService.showError(
        'Elegí un método de pago para continuar.',
      );
      return;
    }

    // Si la reserva expiró, la reiniciamos en vez de bloquear.
    // (La validación real es por stock, no por tiempo.)
    if (this.countdownExpired()) {
      this._startCountdown();
    }

    const cartItems = this.cartService.cartItems();
    if (!cartItems || cartItems.length === 0) {
      this.notificationService.showError('Tu carrito está vacío.');
      return;
    }

    // Validación autoritativa de stock vía Use Case
    const targetBranchId =
      this.branchService.getCurrentBranchId() ||
      TENANT_CONSTANTS.DEFAULT_BRANCH_ID;
    const stockValidation = await this.validateStockUseCase.execute({
      branchId: targetBranchId,
      items: cartItems.map((item) => ({
        productId: item.product.id,
        productName: item.product.name,
        quantity: item.quantity,
      })),
    });

    if (!stockValidation.ok) {
      const errorMsg = stockValidation.conflicts
        .map(
          (c) =>
            `Stock insuficiente para "${c.productName}". Disponible: ${c.available}, solicitado: ${c.requested}`,
        )
        .join('. ');
      this.notificationService.showError(errorMsg);
      return;
    }

    this.isProcessing.set(true);

    const formVal = this.checkoutForm.getRawValue();
    const subtotal = this.cartService.totalPrice();
    const shippingCost = this.effectiveShippingCost();

    const pointsDiscount = this.pointsDiscountValue();
    const couponDiscount = this.couponDiscount();
    const totalDiscount = pointsDiscount + couponDiscount;
    const total = Math.max(0, subtotal + shippingCost - totalDiscount);

    const isPickup = this.selectedShippingMethod() === 'pickup';
    const branchName = this.branchService.currentBranch()?.name || 'Arecofix';

    const addressStr = isPickup
      ? `Retiro en ${branchName}`
      : `${formVal.address.street} ${formVal.address.number}, ${formVal.address.neighborhood
        ? formVal.address.neighborhood + ', '
        : ''
      }${formVal.address.city} (CP: ${formVal.address.postal_code})`;

    const currentUser = this.authService.getCurrentUser();
    let guestSessionId: string | undefined;
    if (!currentUser && isPlatformBrowser(this.platformId)) {
      guestSessionId = localStorage.getItem('cart_session_id') || undefined;
    }

    const order: Order = {
      customer_name: formVal.name || formVal.email?.split('@')[0] || 'Cliente',
      customer_email: formVal.email,
      customer_phone: formVal.phone || '',
      shipping_address: isPickup
        ? ({ type: 'pickup', branch: branchName } as any)
        : formVal.address,
      status: 'pending_payment',
      subtotal,
      tax: 0,
      discount: totalDiscount,
      total,
      total_amount: total,
      payment_method: method,
      notes: formVal.notes,
      user_id: currentUser?.id,
      session_id: guestSessionId,
      branch_id: this.branchService.getCurrentBranchId() || undefined,
    };

    const orderItems: OrderItem[] = cartItems.map((item) => {
      const finalPrice = item.product.convertedPrice || item.product.price;
      return {
        cart_item_id: item.cartItemId,
        product_name: item.product.name,
        product_id: item.product.id,
        quantity: item.quantity,
        unit_price: finalPrice,
        subtotal: finalPrice * item.quantity,
      };
    });

    try {
      order.items = orderItems;
      const created = await firstValueFrom(
        this.orderService.createOrder(order),
      );
      if (!created) throw new Error('No se pudo crear la orden.');

      this.currentOrder.set(created);
      this.paymentService.orderStatus.set('pending_payment');

      // Mensaje de contacto (no bloqueante)
      const itemsList = cartItems
        .map((i) => {
          const p = i.product.convertedPrice || i.product.price;
          return `- ${i.product.name} (x${i.quantity}) - $${(
            p * i.quantity
          ).toFixed(2)}`;
        })
        .join('\n');

      const methodLabel =
        method === 'digital'
          ? 'Pago Digital'
          : method === 'credit_card'
            ? 'Mercado Pago'
            : 'Efectivo (Rapipago/PagoFácil)';

      this.contactService
        .createMessage({
          name: order.customer_name,
          email: formVal.email,
          phone: formVal.phone || '',
          subject: `[RESERVA STOCK] #${created.order_number} - ${order.customer_name} - $${total.toFixed(2)}`,
          message:
            `Reserva de Stock #${created.order_number}\n\n` +
            `Cliente: ${order.customer_name}\n` +
            `Email: ${formVal.email}\n` +
            `Teléfono: ${formVal.phone || '—'}\n` +
            `Dirección: ${addressStr}\n` +
            `Logística: ${isPickup ? 'Retiro en local' : (this.shippingQuote()?.provider || 'Envío a domicilio')}\n` +
            `Costo Envío: $${shippingCost}\n\n` +
            `Productos:\n${itemsList}\n\n` +
            `Descuento cupón: $${couponDiscount.toFixed(2)}\n` +
            `Descuento puntos: $${pointsDiscount.toFixed(2)}\n` +
            `Total: $${total.toFixed(2)}\n\n` +
            `Método: ${methodLabel}\n\n` +
            `Notas: ${formVal.notes || 'Ninguna'}`,
        })
        .catch((e: unknown) =>
          console.warn('Contact message error (non-fatal):', e),
        );

      if (method === 'cash') {
        const ticket = this.paymentService.buildPaymentTicket(
          created.id!,
          created.order_number!,
          total,
        );
        this.paymentTicket.set(ticket);
        this.step.set('pending_payment');
      } else if (method === 'credit_card') {
        const intent = await firstValueFrom(
          this.mercadopagoService.createPreference(
            created.id!,
            orderItems,
            shippingCost,
            order.customer_name!,
          ),
        );
        this.mpPaymentUrl.set(intent.init_point);
        this.step.set('mp_redirect');
      } else {
        this.step.set('pending_payment');
      }

      this.cartService.clearCart();
      this.paymentService.startPolling(created.id!, 20000);

      if (pointsDiscount > 0 && order.user_id) {
        const remainingPoints = Math.max(
          0,
          this.availablePoints() - pointsDiscount,
        );
        try {
          await this.authService.updateUserProfile(order.user_id, {
            points: remainingPoints,
          });
          this.availablePoints.set(remainingPoints);
          this.usePoints.set(false);
        } catch (e) {
          console.warn('Could not deduct points from profile', e);
        }
      }
    } catch (error: any) {
      console.error('Checkout error:', error);

      let errorMsg = error?.message || 'Error desconocido';
      if (errorMsg.includes('permisos') || error?.code === '42501') {
        errorMsg =
          'No tenés permisos para crear la orden. Verificá tu sesión o contactá a soporte.';
      }
      this.notificationService.showError(
        `Error al procesar tu reserva: ${errorMsg}`,
      );
    } finally {
      this.isProcessing.set(false);
    }
  }

  // ─────────────────────────────────────────────────────────
  // Comprobante
  // ─────────────────────────────────────────────────────────
  onProofFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      this.notificationService.showError(
        'Solo se aceptan imágenes o PDF como comprobante.',
      );
      return;
    }

    this.proofFile.set(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) =>
        this.proofPreviewUrl.set(e.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      this.proofPreviewUrl.set(null);
    }
  }

  async submitProof(): Promise<void> {
    const file = this.proofFile();
    const order = this.currentOrder();
    if (!file || !order?.id) {
      this.notificationService.showError(
        'Seleccioná el archivo del comprobante.',
      );
      return;
    }

    try {
      await this.paymentService.uploadPaymentProof(order.id, file);
      this.notificationService.showSuccess(
        'Comprobante enviado. ¡Te avisamos cuando lo validemos!',
      );
      this.step.set('awaiting_verification');
    } catch (err: any) {
      const errorObj = err as { message?: string };
      this.notificationService.showError(
        `No se pudo enviar el comprobante: ${errorObj?.message || 'Error desconocido'
        }`,
      );
    }
  }

  // ─────────────────────────────────────────────────────────
  // Helpers de formato y WhatsApp
  // ─────────────────────────────────────────────────────────
  formatTicketCode(code: string): string {
    return code.replace(/(.{4})/g, '$1 ').trim();
  }

  get whatsappNumber(): string {
    return (this.branchService.currentBranch()?.whatsapp_number || '+5491125960900')
      .replace(/\s/g, '')
      .replace('+', '');
  }

  get whatsappUrl(): string {
    const order = this.currentOrder();
    const name =
      this.checkoutForm.get('name')?.value ||
      this.checkoutForm.get('email')?.value ||
      '';
    const branch = this.branchService.currentBranch()?.name || 'Arecofix';
    const num = order?.order_number || '';
    return `https://wa.me/${this.whatsappNumber}?text=${encodeURIComponent(
      `Hola, completé el pago de mi pedido #${num} en ${branch}. Mi nombre es ${name}. Adjunto comprobante.`,
    )}`;
  }

  // ─────────────────────────────────────────────────────────
  // Countdown interno
  // ─────────────────────────────────────────────────────────
  private _startCountdown(): void {
    this._stopCountdown();
    this.reservationSeconds.set(900);
    if (isPlatformBrowser(this.platformId)) {
      this.countdownInterval = setInterval(() => {
        const current = this.reservationSeconds();
        if (current > 0) {
          this.reservationSeconds.set(current - 1);
        } else {
          this._stopCountdown();
        }
      }, 1000);
    }
  }

  private _stopCountdown(): void {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }
}