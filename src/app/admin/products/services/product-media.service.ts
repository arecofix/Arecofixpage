import { Injectable, inject } from '@angular/core';
import { SupabaseStorageService } from '@app/core/services/supabase-storage.service';
import { AuthService } from '@app/core/services/auth.service';
import { TenantService } from '@app/core/services/tenant.service';
import { ImageProcessor } from '@app/shared/utils/image-processor';

export interface ProductImageAsset {
  key: string;
  url: string;
}

export interface ProductImagePage {
  assets: ProductImageAsset[];
  nextCursor: string | null;
  hasMore: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ProductMediaService {
  private storage = inject(SupabaseStorageService);
  private auth = inject(AuthService);
  private tenant = inject(TenantService);
  private readonly FOLDER = 'products';
  private readonly WORKER_API_URL = 'https://worker.arecofix.com.ar';

  async uploadImage(file: File): Promise<string> {
    const optimizedFile = await ImageProcessor.compress(file);
    return this.storage.uploadFile(optimizedFile, this.FOLDER, 'public-assets', { context: 'ProductImage' });
  }

  async uploadFile(file: File, folder: string): Promise<string> {
    return this.storage.uploadFile(file, folder, 'public-assets', { context: folder });
  }

  async deleteImage(url: string): Promise<void> {
    return this.storage.deleteFile(url, 'public-assets');
  }

  async listTenantProductImages(cursor?: string | null): Promise<ProductImagePage> {
    const accessToken = this.auth.getCurrentSession()?.access_token;
    if (!accessToken) {
      throw new Error('Iniciá sesión para explorar las imágenes del catálogo.');
    }

    const requestUrl = new URL(`${this.WORKER_API_URL}/api/product-images`);
    requestUrl.searchParams.set('limit', '50');
    if (cursor) requestUrl.searchParams.set('cursor', cursor);

    const response = await fetch(requestUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(response.status === 503
        ? 'El explorador de imágenes todavía no está configurado en el servidor.'
        : 'No se pudieron cargar las imágenes del tenant.');
    }

    const payload: unknown = await response.json();
    if (!isProductImagePagePayload(payload)) {
      throw new Error('El servidor devolvió una lista de imágenes inválida.');
    }

    const tenantPrefix = `${this.tenant.getTenantId()}/${this.FOLDER}/`;
    const assets = payload.assets
      .filter((key) => isSafeTenantProductKey(key, tenantPrefix))
      .map((key) => ({ key, url: this.toPublicUrl(key) }));

    return {
      assets,
      nextCursor: payload.nextCursor,
      hasMore: payload.hasMore,
    };
  }

  private toPublicUrl(key: string): string {
    const encodedKey = key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
    return `https://worker.arecofix.com.ar/public-assets/${encodedKey}`;
  }
}

function isProductImagePagePayload(value: unknown): value is {
  assets: string[];
  nextCursor: string | null;
  hasMore: boolean;
} {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return Array.isArray(record['assets']) &&
    record['assets'].every((asset) => typeof asset === 'string') &&
    (record['nextCursor'] === null || typeof record['nextCursor'] === 'string') &&
    typeof record['hasMore'] === 'boolean';
}

function isSafeTenantProductKey(key: string, prefix: string): boolean {
  return key.startsWith(prefix) &&
    !key.startsWith('/') &&
    !key.includes('\\') &&
    !key.split('/').includes('..');
}
