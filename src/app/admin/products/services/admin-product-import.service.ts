import { Injectable, inject } from '@angular/core';
import { CsvService } from '@app/shared/services/csv.service';
import { StringUtils } from '@app/shared/utils/string.utils';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ProductRepository, BulkPriceUpdate, ImportProductSummary } from '@app/features/products/domain/repositories/product.repository';
import { BrandRepository } from '@app/features/products/domain/repositories/brand.repository';
import { CategoryRepository } from '@app/features/products/domain/repositories/category.repository';
import { ProductsStore } from '@app/features/products/application/services/products.store';
import { StockManagementService } from '@app/features/products/application/services/stock-management.service';
import { BranchContextService } from '@app/core/services/branch-context.service';
import { AdminProductService } from './admin-product.service';
import { TenantService } from '@app/core/services/tenant.service';
import { BranchRepository } from '@app/core/repositories/branch.repository';
import { SUPABASE_CLIENT } from '@app/core/di/supabase-token';
import { Product } from '@app/features/products/domain/entities/product.entity';

export interface ImportReport {
    inserted: number;
    priceUpdated: number;
    renamed: number;
    skipped: number;
    details: string[];
}

export interface CsvRow {
    id?: string;
    name: string;
    price: number;
    stock?: number;
    sku?: string;
    barcode?: string;
    description?: string;
    category_id?: string;
    brand_id?: string;
    image_url?: string;
    slug?: string;
    cost_price?: number;
    is_active?: boolean;
    is_featured?: boolean;
    branch_id?: string;
    model_id?: string;
}

@Injectable({
    providedIn: 'root'
})
export class AdminProductImportService {
    private csvService = inject(CsvService);
    private adminProductService = inject(AdminProductService);
    private productRepo = inject(ProductRepository);
    private brandRepo = inject(BrandRepository);
    private categoryRepo = inject(CategoryRepository);
    private productsStore = inject(ProductsStore);
    private stockService = inject(StockManagementService);
    private branchContextService = inject(BranchContextService);
    private tenantService = inject(TenantService);
    private branchRepository = inject(BranchRepository);
    private supabase = inject(SUPABASE_CLIENT);

    /**
     * Canonical unified export compatible with both Meta Commerce Manager (CSV/Feed)
     * and readable Excel price lists / re-import.
     */
    async exportUnifiedCatalogCSV(): Promise<void> {
        const [products, brands, categories] = await Promise.all([
            this.adminProductService.getProducts(),
            this.adminProductService.getBrands(),
            this.adminProductService.getCategories(),
        ]);
        if (!products.length) return;

        const brandMap = new Map(brands.map(b => [b.id, b.name]));
        const categoryMap = new Map(categories.map(c => [c.id, c.name]));

        const unifiedRows = products.map(p => {
            let imageLink = p.image_url || '';
            if (imageLink && !imageLink.startsWith('http')) {
                const cleanPath = imageLink.startsWith('/') ? imageLink.substring(1) : imageLink;
                imageLink = `${environment.supabaseUrl}/storage/v1/object/public/public-assets/${cleanPath}`;
            }

            const productLink = `${environment.baseUrl}/productos/${p.slug}`;
            const priceValue = Number(p.price) || 0;
            const currency = p.currency || 'ARS';
            const formattedPrice = `${priceValue.toFixed(2)} ${currency}`;
            const availability = (p.is_active && (p.stock > 0 || p.stock === null)) ? 'in stock' : 'out of stock';
            const title = p.name || p.description || 'Producto sin nombre';

            return {
                id: p.id,
                title,
                description: (p.description || title).substring(0, 9000),
                availability,
                condition: 'new',
                price: formattedPrice,
                link: productLink,
                image_link: imageLink,
                brand: brandMap.get(p.brand_id || '') || environment.appName,
                quantity_to_sell_on_facebook: p.stock ?? 0,
                google_product_category: '',
                category: categoryMap.get(p.category_id || '') || '',
                sku: p.sku || '',
                barcode: p.barcode || '',
                cost_price: p.cost_price ?? 0,
                is_active: p.is_active ?? true,
                is_featured: p.is_featured ?? false,
                slug: p.slug || '',
            };
        });

        const headers = [
            'id', 'title', 'description', 'availability', 'condition', 'price',
            'link', 'image_link', 'brand', 'quantity_to_sell_on_facebook',
            'google_product_category', 'category', 'sku', 'barcode',
            'cost_price', 'is_active', 'is_featured', 'slug',
        ];
        const dateTag = new Date().toISOString().split('T')[0];
        this.csvService.exportToCsv(unifiedRows as any, `catalogo_arecofix_${dateTag}`, headers as any);
    }

    async exportProductsToCSV(): Promise<void> {
        return this.exportUnifiedCatalogCSV();
    }

    async exportToMetaCSV(): Promise<void> {
        return this.exportUnifiedCatalogCSV();
    }

    async validateProductsForMeta(): Promise<{ id: string, name: string, issues: string[] }[]> {
        const products = await this.adminProductService.getProducts();
        const brands = await this.adminProductService.getBrands();
        const brandMap = new Map(brands.map(b => [b.id, b.name]));
        
        const report: { id: string, name: string, issues: string[] }[] = [];
        const seenIds = new Set<string>();
        const seenSkus = new Set<string>();
        const duplicateIds = new Set<string>();
        const duplicateSkus = new Set<string>();

        for (const p of products) {
            if (seenIds.has(p.id)) duplicateIds.add(p.id);
            seenIds.add(p.id);

            if (p.sku) {
                const normSku = p.sku.trim().toLowerCase();
                if (seenSkus.has(normSku)) duplicateSkus.add(normSku);
                seenSkus.add(normSku);
            }
        }

        for (const p of products) {
            const issues: string[] = [];
            
            if (!p.name) issues.push('Falta Título (name)');
            if (!p.description) issues.push('Falta Descripción');
            if (p.price <= 0) issues.push('Precio debe ser mayor a 0');
            if (!p.image_url) issues.push('Falta Imagen Principal');
            if (!p.brand_id || !brandMap.has(p.brand_id)) issues.push('Falta Marca válida');
            if (!p.slug) issues.push('Falta Slug para generar enlace');
            
            if (duplicateIds.has(p.id)) issues.push('ID Duplicado (Conflicto interno)');
            if (p.sku && duplicateSkus.has(p.sku.trim().toLowerCase())) issues.push(`SKU Duplicado: ${p.sku}`);

            if (p.image_url && !p.image_url.startsWith('http')) {
                if (p.image_url.includes(' ') || p.image_url.includes('?')) {
                     issues.push('URL de imagen contiene caracteres inválidos');
                }
            }

            if (issues.length > 0) {
                report.push({ id: p.id, name: p.name || 'Sin Nombre', issues });
            }
        }

        return report;
    }

    async importProductsFromCSV(file: File): Promise<ImportReport> {
        const parseResult = await this.csvService.parse<CsvRow>(file, (values, headers) => {
            const raw: Record<string, string | null> = {};
            headers.forEach((h: string, i: number) => {
                const key = h.trim().toLowerCase();
                const v = values[i]?.trim();
                raw[key] = v === '' || v === undefined ? null : v;
            });

            const name = (raw['title'] || raw['name'] || raw['nombre'] || '').trim();
            const parsedPrice = this._parsePrice(raw['price'] || raw['precio']);
            if (!name || parsedPrice === null) {
                return null;
            }

            const rawId = raw['id'];
            const id = rawId && rawId !== 'new' && rawId !== '' ? rawId : undefined;

            const rawStock = raw['quantity_to_sell_on_facebook'] ?? raw['stock'];
            const availability = (raw['availability'] || '').toLowerCase();
            const parsedStock = rawStock !== null && rawStock !== undefined && !isNaN(Number(rawStock))
                ? Number(rawStock)
                : availability === 'out of stock'
                    ? 0
                    : undefined;

            const rawCost = raw['cost_price'];
            const parsedCost = rawCost !== null && rawCost !== undefined ? this._parsePrice(rawCost) ?? undefined : undefined;

            const parseOptionalBool = (val: string | null | undefined): boolean | undefined => {
                if (val === null || val === undefined) return undefined;
                const lower = val.toLowerCase();
                if (lower === 'true' || lower === '1' || lower === 'si' || lower === 'sí') return true;
                if (lower === 'false' || lower === '0' || lower === 'no') return false;
                return undefined;
            };

            return {
                id,
                name,
                price: parsedPrice,
                stock: parsedStock,
                sku: raw['sku'] || undefined,
                barcode: raw['barcode'] || undefined,
                description: raw['description'] || raw['descripcion'] || undefined,
                category_id: raw['category'] || raw['category_id'] || raw['categoria'] || undefined,
                brand_id: raw['brand'] || raw['brand_id'] || raw['marca'] || undefined,
                image_url: raw['image_link'] || raw['image_url'] || undefined,
                slug: raw['slug'] || undefined,
                cost_price: parsedCost,
                is_active: parseOptionalBool(raw['is_active']),
                is_featured: parseOptionalBool(raw['is_featured']),
                branch_id: raw['branch_id'] || raw['branch'] || undefined,
                model_id: raw['model_id'] || raw['model'] || raw['modelo'] || undefined,
            } as CsvRow;
        });

        const csvRows: CsvRow[] = parseResult.data as CsvRow[];
        const skipped = parseResult.errors;

        if (csvRows.length === 0) {
            return { inserted: 0, priceUpdated: 0, renamed: 0, skipped, details: ['No se encontraron filas válidas en el CSV.'] };
        }

        const tenantId = this.tenantService.getTenantId();
        const [existing, allBrands, allCategories] = await Promise.all([
            firstValueFrom(this.productRepo.getAllForImport()),
            this.adminProductService.getBrands(),
            this.adminProductService.getCategories()
        ]);
        const brands = allBrands.filter(brand => brand.tenant_id === tenantId);
        const categories = allCategories.filter(category => category.tenant_id === tenantId);

        const modelRows = csvRows.some(row => row.model_id)
            ? await this.supabase.from('models').select('id, name, tenant_id, brand_id').eq('tenant_id', tenantId).is('deleted_at', null)
            : { data: [], error: null };
        if (modelRows.error) {
            return { inserted: 0, priceUpdated: 0, renamed: 0, skipped, details: ['No se pudieron validar los modelos del tenant.'] };
        }
        const modelById = new Set((modelRows.data || []).map(model => model.id as string));
        const modelByName = new Map((modelRows.data || []).map(model => [this._normaliseName(model.name as string), model.id as string]));

        const byId   = new Map<string, ImportProductSummary>();
        const bySku  = new Map<string, ImportProductSummary>();
        const byName = new Map<string, ImportProductSummary>(); 
        const bySlug = new Set<string>();

        for (const p of existing) {
            byId.set(p.id, p);
            if (p.sku) bySku.set(p.sku.trim().toLowerCase(), p);
            byName.set(this._normaliseName(p.name), p);
            bySlug.add(p.slug);
        }

        const brandByName = new Map<string, string>();   
        const brandById   = new Set<string>();             
        brands.forEach(b => { brandByName.set(this._normaliseName(b.name), b.id); brandById.add(b.id); });

        const catByName = new Map<string, string>();      
        const catById   = new Set<string>();               
        categories.forEach(c => { catByName.set(this._normaliseName(c.name), c.id); catById.add(c.id); });

        const invalidUuidReferences: string[] = [];
        for (const row of csvRows) {
            if (row.brand_id && this._isUuid(row.brand_id) && !brandById.has(row.brand_id)) {
                invalidUuidReferences.push(`Marca ${row.brand_id} no pertenece al tenant actual (${row.name}).`);
            }
            if (row.category_id && this._isUuid(row.category_id) && !catById.has(row.category_id)) {
                invalidUuidReferences.push(`Categoría ${row.category_id} no pertenece al tenant actual (${row.name}).`);
            }
            if (row.model_id && this._isUuid(row.model_id) && !modelById.has(row.model_id)) {
                invalidUuidReferences.push(`Modelo ${row.model_id} no pertenece al tenant actual (${row.name}).`);
            }
        }
        if (invalidUuidReferences.length > 0) {
            return { inserted: 0, priceUpdated: 0, renamed: 0, skipped, details: invalidUuidReferences };
        }

        const newRows = csvRows.filter(row => !this._findExisting(row, byId, bySku, byName));
        const selectedBranchIds = new Set(newRows.map(row => row.branch_id?.trim() || this.branchContextService.getBranchId()).filter((id): id is string => Boolean(id)));
        if (newRows.some(row => !(row.branch_id?.trim() || this.branchContextService.getBranchId()))) {
            const missingBranchRows = newRows
                .filter(row => !(row.branch_id?.trim() || this.branchContextService.getBranchId()))
                .map(row => `Seleccioná una sucursal antes de importar ${row.name}.`);
            return { inserted: 0, priceUpdated: 0, renamed: 0, skipped, details: missingBranchRows };
        }
        for (const selectedBranchId of selectedBranchIds) {
            const branch = await firstValueFrom(this.branchRepository.getById(selectedBranchId));
            if (!branch || branch.tenant_id !== tenantId) {
                return {
                    inserted: 0,
                    priceUpdated: 0,
                    renamed: 0,
                    skipped,
                    details: [`La sucursal ${selectedBranchId} no existe o no pertenece al tenant actual.`]
                };
            }
        }

        const details: string[] = [];
        const brandNamesToCreate = new Map<string, string>();
        const catNamesToCreate = new Map<string, string>();

        for (const row of csvRows) {
            if (row.brand_id) {
                if (!this._isUuid(row.brand_id)) {
                    const normName = this._normaliseName(row.brand_id);
                    if (!brandByName.has(normName) && !brandNamesToCreate.has(normName)) {
                        brandNamesToCreate.set(normName, row.brand_id.trim());
                    }
                }
            }
            if (row.category_id) {
                if (!this._isUuid(row.category_id)) {
                    const normName = this._normaliseName(row.category_id);
                    if (!catByName.has(normName) && !catNamesToCreate.has(normName)) {
                        catNamesToCreate.set(normName, row.category_id.trim());
                    }
                }
            }
        }

        await Promise.all(Array.from(brandNamesToCreate.entries()).map(async ([normName, displayName]) => {
            try {
                const newBrand = await firstValueFrom(
                    this.brandRepo.create({ name: displayName, slug: StringUtils.slugify(displayName), is_active: true } as any)
                );
                brandByName.set(normName, newBrand.id);
                brandById.add(newBrand.id);
                details.push(`ℹ️ Marca creada automáticamente: ${displayName}`);
            } catch (e: any) {
                details.push(`⚠️ No se pudo crear la marca "${displayName}": ${e.message ?? e}`);
            }
        }));

        await Promise.all(Array.from(catNamesToCreate.entries()).map(async ([normName, displayName]) => {
            try {
                const newCat = await firstValueFrom(
                    this.categoryRepo.create({ name: displayName, slug: StringUtils.slugify(displayName), type: 'product', is_active: true } as any)
                );
                catByName.set(normName, newCat.id);
                catById.add(newCat.id);
                details.push(`ℹ️ Categoría creada automáticamente: ${displayName}`);
            } catch (e: any) {
                details.push(`⚠️ No se pudo crear la categoría "${displayName}": ${e.message ?? e}`);
            }
        }));

        const priceUpdates: BulkPriceUpdate[] = [];   
        const toInsert: Partial<Product>[] = [];
        const usedSlugsInBatch = new Set<string>();
        const unresolvedReferences: string[] = [];

        for (const row of csvRows) {
            const brandId = this._resolveId(row.brand_id, brandById, brandByName);
            const catId = this._resolveId(row.category_id, catById, catByName);
            const modelId = this._resolveModelId(row.model_id, modelById, modelByName);
            const found = this._findExisting(row, byId, bySku, byName);
            let hasUnresolvedReference = false;

            if (row.brand_id && !brandId) {
                unresolvedReferences.push(`Marca no válida en tenant para ${row.name}`);
                hasUnresolvedReference = true;
            }
            if (row.category_id && !catId) {
                unresolvedReferences.push(`Categoría no válida en tenant para ${row.name}`);
                hasUnresolvedReference = true;
            }
            if (row.model_id && !modelId) {
                unresolvedReferences.push(`Modelo no válido en tenant para ${row.name}`);
                hasUnresolvedReference = true;
            }
            if (hasUnresolvedReference) continue;

            if (found) {
                const safePrice = Math.min(row.price, 99999999.99);
                const update: BulkPriceUpdate = { id: found.id, price: safePrice };

                if (this._isGenericRepuesto(found.name) && row.name && !this._isGenericRepuesto(row.name)) {
                    update.newName = row.name;
                }
                if (row.description !== undefined) update.description = row.description;
                if (row.stock !== undefined) update.stock = Math.min(row.stock, 99999);
                if (brandId !== undefined) update.brand_id = brandId;
                if (catId !== undefined) update.category_id = catId;
                if (modelId !== undefined) update.model_id = modelId;
                // Keep the imported primary first while preserving the product's other gallery images.
                if (row.image_url !== undefined) {
                    update.image_url = row.image_url;
                    const primaryUrl = row.image_url.trim();
                    update.gallery_urls = [...new Set([
                        primaryUrl,
                        ...(found.gallery_urls ?? []).filter((url) => url.trim().length > 0),
                    ].filter((url) => url.trim().length > 0))];
                }
                if (row.sku !== undefined) update.sku = row.sku;
                if (row.barcode !== undefined) update.barcode = row.barcode;
                if (row.cost_price !== undefined) update.cost_price = row.cost_price;
                if (row.is_active !== undefined) update.is_active = row.is_active;
                if (row.is_featured !== undefined) update.is_featured = row.is_featured;

                priceUpdates.push(update);
            } else {
                let baseSlug = row.slug || StringUtils.slugify(row.name);
                let slug = baseSlug;
                let counter = 1;
                while (bySlug.has(slug) || usedSlugsInBatch.has(slug)) {
                    slug = `${baseSlug}-${counter++}`;
                }
                usedSlugsInBatch.add(slug);

                const branchId = row.branch_id?.trim() || this.branchContextService.getBranchId() || undefined;
                toInsert.push({
                    name: row.name,
                    slug: slug,
                    price: Math.min(row.price, 99999999.99),
                    stock: Math.min(row.stock ?? 1, 99999), 
                    sku: row.sku || undefined,
                    barcode: row.barcode || undefined,
                    description: row.description || '',
                    category_id: catId || undefined,
                    brand_id: brandId || undefined,
                    model_id: modelId || undefined,
                    tenant_id: tenantId,
                    branch_id: branchId,
                    is_global: false,
                    // Keep gallery_urls complete and ordered, with the primary image first.
                    image_url: row.image_url || undefined,
                    gallery_urls: row.image_url ? [row.image_url] : [],
                    cost_price: row.cost_price || 0,
                    is_active: row.is_active ?? true,
                    is_featured: row.is_featured ?? false,
                });
            }
        }

        if (unresolvedReferences.length > 0) {
            return { inserted: 0, priceUpdated: 0, renamed: 0, skipped, details: unresolvedReferences };
        }

        let priceUpdated = 0;
        let renamed = 0;
        let inserted = 0;

        if (priceUpdates.length > 0) {
            try {
                const { updated, errors: updateErrors } = await firstValueFrom(
                    this.productRepo.bulkUpdatePrices(priceUpdates)
                );
                priceUpdated = priceUpdates.filter(u => !u.newName).length;
                renamed = priceUpdates.filter(u => !!u.newName).length;
                details.push(`✅ ${updated} productos actualizados (precio${renamed > 0 ? ` + ${renamed} renombrados` : ''}).`);
                if (updateErrors > 0) {
                    details.push(`⚠️ ${updateErrors} actualizaciones fallaron.`);
                }
            } catch (e: any) {
                details.push(`⚠️ Error crítico en actualización de precios: ${e.message}`);
            }
        }

        if (toInsert.length > 0) {
            const INSERT_CHUNK = 100;
            for (let i = 0; i < toInsert.length; i += INSERT_CHUNK) {
                const chunk = toInsert.slice(i, i + INSERT_CHUNK);
                try {
                    const upserted = await firstValueFrom(this.productRepo.upsertMany(chunk));
                    inserted += (upserted || []).length;
                    
                    const currentBranchId = this.branchContextService.getBranchId();
                    if (upserted && upserted.length > 0) {
                        for (const product of upserted) {
                            const originalItem = chunk.find(item => item.slug === product.slug);
                            const stockBranchId = originalItem?.branch_id || currentBranchId;
                            if (originalItem?.stock !== undefined && stockBranchId) {
                                await this.stockService.updateStock(product.id, stockBranchId, originalItem.stock);
                            }
                        }
                    }
                } catch (e: any) {
                    let errorMsg = e.message;
                    if (errorMsg.includes('products_brand_id_fkey')) {
                        errorMsg = 'Marca no encontrada';
                    } else if (errorMsg.includes('numeric field overflow')) {
                        errorMsg = 'Número demasiado grande';
                    } else if (errorMsg.includes('duplicate key')) {
                        errorMsg = 'Nombre o SKU ya existe';
                    }
                    details.push(`⚠️ Error lote ${Math.floor(i / INSERT_CHUNK) + 1}: ${errorMsg}`);
                }
            }
            details.push(`🆕 ${inserted} productos nuevos insertados.`);
        }

        if (inserted > 0 || priceUpdated > 0 || renamed > 0) {
            this.productsStore.clearCache();
        }
        return { inserted, priceUpdated, renamed, skipped, details };
    }

    private _findExisting(
        row: CsvRow,
        byId: Map<string, ImportProductSummary>,
        bySku: Map<string, ImportProductSummary>,
        byName: Map<string, ImportProductSummary>
    ): ImportProductSummary | null {
        if (row.id && byId.has(row.id)) return byId.get(row.id)!;
        if (row.sku) {
            const skuMatch = bySku.get(row.sku.trim().toLowerCase());
            if (skuMatch) return skuMatch;
        }
        const normName = this._normaliseName(row.name);
        return byName.get(normName) ?? null;
    }

    private _normaliseName(name: string): string {
        return (name || '').toLowerCase().trim().replace(/\s+/g, ' ');
    }

    private _isGenericRepuesto(name: string): boolean {
        const n = (name || '').trim().toLowerCase();
        return n === 'repuesto' || n.startsWith('repuesto ') || n.endsWith(' repuesto');
    }

    private _resolveId(
        rawValue: string | undefined,
        validIds: Set<string>,
        nameMap: Map<string, string>,
    ): string | undefined {
        if (!rawValue) return undefined;
        if (this._isUuid(rawValue)) {
            return validIds.has(rawValue) ? rawValue : undefined;
        }
        return nameMap.get(this._normaliseName(rawValue));
    }

    private _resolveModelId(
        rawValue: string | undefined,
        validIds: Set<string>,
        nameMap: Map<string, string>,
    ): string | undefined {
        if (!rawValue) return undefined;
        if (this._isUuid(rawValue)) return validIds.has(rawValue) ? rawValue : undefined;
        return nameMap.get(this._normaliseName(rawValue));
    }

    /**
     * Parses prices from plain numbers ("15000"), Meta format ("15000.00 ARS"),
     * or Argentine/US formatted currency ("$ 15.000,50").
     */
    private _parsePrice(rawValue: string | null | undefined): number | null {
        if (!rawValue) return null;
        const cleaned = rawValue.replace(/[A-Za-z$\s]/g, '').trim();
        if (!cleaned) return null;

        // If both '.' and ',' appear, determine decimal separator by last occurrence
        let normalized = cleaned;
        const lastComma = cleaned.lastIndexOf(',');
        const lastDot = cleaned.lastIndexOf('.');
        if (lastComma > -1 && lastDot > -1) {
            normalized = lastComma > lastDot
                ? cleaned.replace(/\./g, '').replace(',', '.')
                : cleaned.replace(/,/g, '');
        } else if (lastComma > -1) {
            normalized = cleaned.replace(',', '.');
        }

        const num = Number(normalized);
        return isNaN(num) ? null : num;
    }

    private _isUuid(text: string): boolean {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-5][0-9a-f]{3}-[089ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        return uuidRegex.test(text);
    }
}
