import { Injectable, inject, signal } from '@angular/core';
import { OrderService } from './order.service';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { OrderStatus, TERMINAL_ORDER_STATUSES } from '../../domain/entities/order.entity';
import { TenantService } from '@app/core/services/tenant.service';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';
import { environment } from '@env/environment';
import { interval, Subscription, firstValueFrom } from 'rxjs';

export interface PaymentTicket {
  orderId: string;
  orderNumber: string;
  total: number;
  ticketCode: string;
  expiresAt: Date;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private orderService    = inject(OrderService);
  private supabase        = inject(SUPABASE_CLIENT);
  private tenantService   = inject(TenantService);

  /** Signals for reactive UI updates */
  orderStatus = signal<OrderStatus | null>(null);
  isUploadingProof = signal(false);
  proofUploadUrl = signal<string | null>(null);

  private pollingSubscription: Subscription | null = null;

  /**
   * Generates a unique barcode-style ticket code for cash payment.
   */
  generateTicketCode(orderNumber: string): string {
    const base = orderNumber.replace('ORD-', '');
    const random = Math.floor(Math.random() * 9000 + 1000);
    const timestamp = Date.now().toString().slice(-6);
    return `AF${base}${random}${timestamp}`.toUpperCase();
  }

  /**
   * Creates a payment ticket payload for display.
   */
  buildPaymentTicket(orderId: string, orderNumber: string, total: number): PaymentTicket {
    const ticketCode = this.generateTicketCode(orderNumber);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h to pay
    return { orderId, orderNumber, total, ticketCode, expiresAt };
  }

  /**
   * Uploads a payment proof to the PRIVATE `payment-proofs` bucket and updates
   * the order with the authenticated endpoint URL (Sprint 0.7c / Critical 2).
   *
   * The previous implementation uploaded to public-assets through the
   * Cloudflare R2 worker and stored a public CDN URL, which exposed every
   * payment proof to anyone with the link.
   */
  async uploadPaymentProof(orderId: string, file: File): Promise<string> {
    this.isUploadingProof.set(true);
    try {
      const allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
      if (!allowedMimeTypes.includes(file.type)) {
        throw new Error('El comprobante debe ser PDF, JPG, PNG o WebP.');
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('El comprobante no puede superar los 5 MB.');
      }

      const tenantId = this.tenantService.getTenantId();
      const extensionCandidate = file.name.split('.').pop()?.toLowerCase() ?? '';
      const fileExt = /^[a-z0-9]{1,8}$/.test(extensionCandidate) ? extensionCandidate : 'bin';
      const storagePath = `${tenantId}/payment-proofs/${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;

      const { error: uploadError } = await this.supabase.storage
        .from('payment-proofs')
        .upload(storagePath, file, {
          contentType: file.type,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw uploadError;
      }

      const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
      const url = `${environment.supabaseUrl}/storage/v1/object/authenticated/payment-proofs/${encodedPath}`;
      this.proofUploadUrl.set(url);

      // Transition order to AWAITING_VERIFICATION + save proof URL in one patch
      let query = this.supabase
        .from('orders')
        .update({
          status: 'awaiting_verification',
          payment_proof_url: url,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      if (tenantId !== TENANT_CONSTANTS.FALLBACK_ID) {
        query = query.eq('tenant_id', tenantId);
      }
      const { error: updateError } = await query;
      if (updateError) {
        throw updateError;
      }

      // Also update the reactive status signal
      this.orderStatus.set('awaiting_verification');

      return url;
    } finally {
      this.isUploadingProof.set(false);
    }
  }

  /**
   * Starts polling Supabase every N seconds to check if an order has been PAID.
   * Stops automatically once PAID or CANCELLED/COMPLETED is detected.
   */
  startPolling(orderId: string, intervalMs: number = 15000): void {
    this.stopPolling();
    this.pollingSubscription = interval(intervalMs).subscribe(async () => {
      try {
        const order = await firstValueFrom(this.orderService.getOrderById(orderId));
        if (order) {
          this.orderStatus.set(order.status);
          if (TERMINAL_ORDER_STATUSES.includes(order.status)) {
            this.stopPolling();
          }
        }
      } catch (_) {
        // Silently absorb polling errors to avoid UI disruption
      }
    });
  }

  stopPolling(): void {
    if (this.pollingSubscription) {
      this.pollingSubscription.unsubscribe();
      this.pollingSubscription = null;
    }
  }
}
