import { Injectable, inject } from '@angular/core';
import { ProductStockRepository } from '@app/features/products/domain/repositories/product-stock.repository';
import { StockConflict } from '../../domain/errors/stock-conflict.error';

export interface ValidateStockItem {
  productId: string;
  productName: string;
  quantity: number;
}

export interface ValidateStockRequest {
  branchId: string;
  items: ValidateStockItem[];
}

export interface ValidateStockSuccess {
  ok: true;
}

export interface ValidateStockFailure {
  ok: false;
  conflicts: StockConflict[];
}

export type ValidateStockResult = ValidateStockSuccess | ValidateStockFailure;

@Injectable({
  providedIn: 'root',
})
export class ValidateStockUseCase {
  private stockRepository = inject(ProductStockRepository);

  async execute(request: ValidateStockRequest): Promise<ValidateStockResult> {
    const { branchId, items } = request;

    // 1. Short-circuit if cart is empty
    if (!items || items.length === 0) {
      return { ok: true };
    }

    // 2. Aggregate quantities by productId and deduplicate productIds
    const requestedQuantities = new Map<string, { name: string; quantity: number }>();
    for (const item of items) {
      if (!item.productId) continue;
      const current = requestedQuantities.get(item.productId);
      if (current) {
        current.quantity += item.quantity;
      } else {
        requestedQuantities.set(item.productId, {
          name: item.productName || 'Producto',
          quantity: item.quantity,
        });
      }
    }

    const uniqueProductIds = Array.from(requestedQuantities.keys());
    if (uniqueProductIds.length === 0) {
      return { ok: true };
    }

    // 3. Fetch current live stock for the branch
    const stockMap = await this.stockRepository.getStockByBranch(branchId, uniqueProductIds);

    // 4. Validate stock levels: available < requested => conflict
    const conflicts: StockConflict[] = [];
    for (const [productId, req] of requestedQuantities.entries()) {
      const available = stockMap.get(productId) ?? 0;
      if (available < req.quantity) {
        conflicts.push({
          productId,
          productName: req.name,
          requested: req.quantity,
          available,
        });
      }
    }

    if (conflicts.length > 0) {
      return {
        ok: false,
        conflicts,
      };
    }

    return { ok: true };
  }
}
