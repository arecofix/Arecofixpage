import { Component, ChangeDetectionStrategy, signal, inject, model, output, ElementRef, ViewChild, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { ProductImageAsset, ProductMediaService } from '../../services/product-media.service';

export interface ProductMedia {
  url: string;
  color?: string;
  order?: number;
}

@Component({
  selector: 'app-product-images-manager',
  standalone: true,
  imports: [DragDropModule, FormsModule],
  templateUrl: './product-images-manager.component.html',
  styles: [`
    .cdk-drag-preview {
      box-shadow: 0 5px 5px -3px rgba(0, 0, 0, 0.2),
                  0 8px 10px 1px rgba(0, 0, 0, 0.14),
                  0 3px 14px 2px rgba(0, 0, 0, 0.12);
      opacity: 0.8;
      border-radius: 0.5rem;
    }
    .cdk-drag-placeholder {
      opacity: 0;
    }
    .cdk-drag-animating {
      transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
    }
    .image-list.cdk-drop-list-dragging .image-item:not(.cdk-drag-placeholder) {
      transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductImagesManagerComponent implements OnDestroy {
  private mediaService = inject(ProductMediaService);

  @ViewChild('cameraVideo') private cameraVideo?: ElementRef<HTMLVideoElement>;

  // Models
  images = model<ProductMedia[]>([]);
  uploading = model<boolean>(false);
  
  // Outputs
  onError = output<string>();

  // Colors
  availableColors = [
    { name: 'Negro', class: 'bg-black' },
    { name: 'Blanco', class: 'bg-white text-black border border-gray-200' },
    { name: 'Gris', class: 'bg-gray-500' },
    { name: 'Plata', class: 'bg-slate-300 text-black' },
    { name: 'Azul', class: 'bg-blue-600' },
    { name: 'Rojo', class: 'bg-red-600' },
    { name: 'Verde', class: 'bg-green-600' },
    { name: 'Dorado', class: 'bg-yellow-500' },
    { name: 'Rosa', class: 'bg-pink-400' },
    { name: 'Púrpura', class: 'bg-purple-600' }
  ];

  // State
  isCameraOpen = signal(false);
  stream = signal<MediaStream | null>(null);
  imageUrlInput = signal('');
  bucketAssets = signal<ProductImageAsset[]>([]);
  bucketCursor = signal<string | null>(null);
  bucketHasMore = signal(false);
  bucketBrowserOpen = signal(false);
  loadingBucket = signal(false);
  
  // Drag & Drop
  drop(event: CdkDragDrop<ProductMedia[]>) {
    const currentImages = [...this.images()];
    moveItemInArray(currentImages, event.previousIndex, event.currentIndex);
    this.images.set(currentImages);
  }

  // File Upload
  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;

    const files = Array.from(input.files);
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
    const maxSizeBytes = 5 * 1024 * 1024; // 5 MB

    for (const file of files) {
      if (!allowedTypes.includes(file.type)) {
        this.onError.emit(`Formato de archivo no permitido: ${file.name}. Solo se admiten JPG, PNG, WEBP o SVG.`);
        input.value = '';
        return;
      }
      if (file.size > maxSizeBytes) {
        this.onError.emit(`El archivo ${file.name} supera el tamaño máximo permitido de 5 MB.`);
        input.value = '';
        return;
      }
    }

    this.uploading.set(true);
    try {
      const uploadPromises = files.map(file => this.mediaService.uploadImage(file));
      const urls = await Promise.all(uploadPromises);
      const newMedia: ProductMedia[] = urls.map(url => ({ url, color: '' }));
      this.images.update(imgs => [...imgs, ...newMedia]);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al subir imagen';
      this.onError.emit(msg);
    } finally {
      this.uploading.set(false);
      input.value = ''; // Reset input
    }
  }

  addImageFromUrl(): void {
    const input = this.imageUrlInput().trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(input);
    } catch {
      this.onError.emit('Ingresá una URL válida para la imagen.');
      return;
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
      this.onError.emit('La URL de imagen debe usar HTTP o HTTPS y no incluir credenciales.');
      return;
    }

    this.appendImage(parsedUrl.href);
    this.imageUrlInput.set('');
  }

  async toggleBucketBrowser(): Promise<void> {
    if (this.bucketBrowserOpen()) {
      this.bucketBrowserOpen.set(false);
      return;
    }

    this.bucketBrowserOpen.set(true);
    this.bucketAssets.set([]);
    this.bucketCursor.set(null);
    this.bucketHasMore.set(false);
    await this.loadBucketImages();
  }

  async loadMoreBucketImages(): Promise<void> {
    if (this.bucketHasMore() && this.bucketCursor()) {
      await this.loadBucketImages(this.bucketCursor());
    }
  }

  selectBucketImage(asset: ProductImageAsset): void {
    this.appendImage(asset.url);
  }

  isImageSelected(url: string): boolean {
    return this.images().some((image) => image.url === url);
  }

  private async loadBucketImages(cursor: string | null = null): Promise<void> {
    if (this.loadingBucket()) return;
    this.loadingBucket.set(true);
    try {
      const page = await this.mediaService.listTenantProductImages(cursor);
      this.bucketAssets.update((assets) => {
        const byKey = new Map(assets.map((asset) => [asset.key, asset]));
        for (const asset of page.assets) byKey.set(asset.key, asset);
        return [...byKey.values()];
      });
      this.bucketCursor.set(page.nextCursor);
      this.bucketHasMore.set(page.hasMore);
    } catch (error: unknown) {
      this.onError.emit(error instanceof Error ? error.message : 'No se pudieron cargar las imágenes guardadas.');
    } finally {
      this.loadingBucket.set(false);
    }
  }

  private appendImage(url: string): void {
    if (this.images().some((image) => image.url === url)) return;
    this.images.update((images) => [...images, { url, color: '' }]);
  }

  setImageColor(index: number, color: string) {
    this.images.update(imgs => {
      const newImgs = [...imgs];
      newImgs[index] = { ...newImgs[index], color };
      return newImgs;
    });
  }

  removeImage(index: number) {
    this.images.update(imgs => imgs.filter((_, i) => i !== index));
    // Optional: Call service to delete from cloud if desired, usually we wait for save or keep orphans until cleanup
  }

  // Camera Logic
  async toggleCamera() {
    if (this.isCameraOpen()) {
      this.stopCamera();
    } else {
      await this.startCamera();
    }
  }

  async startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      this.stream.set(stream);
      this.isCameraOpen.set(true);
      
      // Attach to video element in view
      setTimeout(() => {
        const video = this.cameraVideo?.nativeElement;
        if (video) video.srcObject = stream;
      }, 0);
    } catch {
      this.onError.emit('No se pudo acceder a la cámara');
    }
  }

  stopCamera() {
    const stream = this.stream();
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
    this.stream.set(null);
    this.isCameraOpen.set(false);
  }

  async capturePhoto() {
    const video = this.cameraVideo?.nativeElement;
    if (!video) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0);
    
    // Convert to blob and upload
    canvas.toBlob((blob) => {
      if (!blob) return;
      void this.uploadCapturedPhoto(blob);
    }, 'image/jpeg', 0.9);
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  private async uploadCapturedPhoto(blob: Blob): Promise<void> {
    const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
    this.uploading.set(true);
    try {
      const url = await this.mediaService.uploadImage(file);
      this.appendImage(url);
      this.stopCamera();
    } catch (error: unknown) {
      this.onError.emit(error instanceof Error ? error.message : 'No se pudo subir la foto capturada.');
    } finally {
      this.uploading.set(false);
    }
  }
}
