import { InjectionToken } from '@angular/core';
import { ProductStockRepository } from '@app/features/products/domain/repositories/product-stock.repository';

export const PRODUCT_STOCK_REPOSITORY = new InjectionToken<ProductStockRepository>('PRODUCT_STOCK_REPOSITORY');
