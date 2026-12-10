
import { Observable } from 'rxjs';
import { Product } from '../entities/product.entity';

import { ProductsParams, ProductsResponse } from '@app/public/products/interfaces';

export interface ImportProductSummary {
    id: string;
    name: string;
    slug: string;
    sku?: string;
    price: number;
    image_url?: string;
    gallery_urls?: string[];
    description?: string;
    category_id?: string;
    brand_id?: string;
    model_id?: string;
}

export interface BulkPriceUpdate {
    id: string;
    price: number;
    /** Optional: if provided, replaces the name only when current name matches 'repuesto' */
    newName?: string;
    /** Optional metadata fields synced during full catalog CSV import */
    description?: string;
    stock?: number;
    brand_id?: string;
    category_id?: string;
    model_id?: string;
    image_url?: string;
    gallery_urls?: string[];
    sku?: string;
    barcode?: string;
    cost_price?: number;
    is_active?: boolean;
    is_featured?: boolean;
}

export abstract class ProductRepository {
    abstract findWithFilters(params: ProductsParams): Observable<ProductsResponse>;

    abstract findLowStock(threshold?: number): Observable<Product[]>;
    abstract findAvailable(): Observable<Product[]>;
    abstract getTopSellers(limit?: number, branch_id?: string): Observable<Product[]>;

    abstract getAll(branch_id?: string): Observable<Product[]>;
    abstract getAllForImport(): Observable<ImportProductSummary[]>;
    abstract getById(id: string): Observable<Product | null>;
    abstract getBySlug(slug: string, publicStock?: boolean): Observable<Product | null>;
    abstract create(product: Product): Observable<Product>;
    abstract update(id: string, product: Partial<Product>): Observable<Product>;
    abstract delete(id: string): Observable<void>;
    abstract softDelete(id: string): Observable<void>;
    
    abstract uploadImage(file: File): Promise<string>;
    abstract upsertMany(products: Partial<Product>[]): Observable<Product[]>;
    abstract updateMany(products: Partial<Product>[]): Observable<void>;
    abstract bulkUpdatePrices(updates: BulkPriceUpdate[]): Observable<{ updated: number; errors: number }>;
    abstract bulkUpdateCategory(ids: string[], categoryId: string): Observable<void>;
    abstract bulkDelete(ids: string[]): Observable<void>;
    abstract search(query: string, categoryId?: string): Observable<Product[]>;
    abstract getPendingApprovals(): Observable<Product[]>;
    abstract approveProduct(id: string): Observable<void>;
    abstract rejectProduct(id: string): Observable<void>;
    abstract getPendingApprovalsCount(): Observable<number>;
    abstract getInventorySummary(branch_id?: string): Observable<{ totalItems: number, totalValue: number, lowStockCount: number }>;
    abstract syncWithMercadoLibre(id: string): Observable<{ success: boolean; ml_item_id: string }>;
}
