import { Injectable, inject } from '@angular/core';
import { ProductStockRepository } from '../../domain/repositories/product-stock.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { DatabaseError } from '@app/core/errors/application.error';
import { TENANT_CONSTANTS } from '@app/core/constants/tenant.constants';

@Injectable({
  providedIn: 'root',
})
export class SupabaseProductStockRepository implements ProductStockRepository {
  private supabase = inject(SUPABASE_CLIENT);

  async getStockByBranch(branchId: string, productIds: string[]): Promise<Map<string, number>> {
    if (!productIds || productIds.length === 0) {
      return new Map<string, number>();
    }

    const { data, error } = await this.supabase
      .from('product_stock_per_branch')
      .select('product_id, quantity')
      .eq('branch_id', branchId)
      .in('product_id', productIds);

    if (error) {
      throw new DatabaseError(error.message, error);
    }

    const stockMap = new Map<string, number>();
    for (const row of (data || [])) {
      if (row.product_id) {
        stockMap.set(row.product_id, Number(row.quantity ?? 0));
      }
    }

    return stockMap;
  }

  async updateBranchStock(productId: string, branchId: string, quantity: number, tenantId: string | null): Promise<void> {
    // Try focused update first
    const { data, error: updateError } = await this.supabase
      .from('product_stock_per_branch')
      .update({ 
        quantity, 
        updated_at: new Date().toISOString() 
      })
      .eq('product_id', productId)
      .eq('branch_id', branchId)
      .select('id')
      .maybeSingle();

    if (updateError) throw new DatabaseError(updateError.message, updateError);

    // If no row was updated, insert it
    if (!data) {
      const { error: insertError } = await this.supabase
        .from('product_stock_per_branch')
        .insert({
          product_id: productId,
          branch_id: branchId,
          tenant_id: tenantId,
          quantity,
          updated_at: new Date().toISOString()
        });

      if (insertError) throw new DatabaseError(insertError.message, insertError);
    }
  }

  async deductStock(productId: string, branchId: string, quantityToDeduct: number, tenantId: string | null): Promise<void> {
    const cleanTenantId = tenantId;

    const { error } = await this.supabase.rpc('deduct_product_stock_v3', {
      p_product_id: productId,
      p_branch_id: branchId,
      p_quantity_to_deduct: quantityToDeduct,
      p_tenant_id: cleanTenantId
    });

    if (error) {
      console.error('[SupabaseProductStockRepository] RPC Failed:', error);
      throw new DatabaseError(error.message, error);
    }
  }
}
