import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProductImagePage, ProductMediaService } from '../../services/product-media.service';
import { ProductImagesManagerComponent } from './product-images-manager.component';

describe('ProductImagesManagerComponent', () => {
  let fixture: ComponentFixture<ProductImagesManagerComponent>;
  let component: ProductImagesManagerComponent;
  let mediaService: {
    uploadImage: jest.Mock<Promise<string>, [File]>;
    uploadFile: jest.Mock<Promise<string>, [File, string]>;
    deleteImage: jest.Mock<Promise<void>, [string]>;
    listTenantProductImages: jest.Mock<Promise<ProductImagePage>, [string | null | undefined]>;
  };

  beforeEach(async () => {
    mediaService = {
      uploadImage: jest.fn().mockResolvedValue('https://worker.arecofix.com.ar/public-assets/tenant/products/upload.webp'),
      uploadFile: jest.fn(),
      deleteImage: jest.fn(),
      listTenantProductImages: jest.fn().mockResolvedValue({ assets: [], nextCursor: null, hasMore: false }),
    };

    await TestBed.configureTestingModule({
      imports: [ProductImagesManagerComponent],
      providers: [{ provide: ProductMediaService, useValue: mediaService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductImagesManagerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('adds only valid HTTP(S) image URLs and skips duplicate URLs', () => {
    const imageUrl = 'https://images.example.com/product.webp';
    component.imageUrlInput.set(imageUrl);
    component.addImageFromUrl();
    component.imageUrlInput.set(imageUrl);
    component.addImageFromUrl();

    expect(component.images()).toEqual([{ url: imageUrl, color: '' }]);
    expect(component.imageUrlInput()).toBe('');
  });

  it('rejects non-HTTP protocols for URL images', () => {
    component.imageUrlInput.set('javascript:alert(1)');
    component.addImageFromUrl();

    expect(component.images()).toEqual([]);
    expect(component.imageUrlInput()).toBe('javascript:alert(1)');
  });

  it('loads tenant bucket assets and adds the selected image to the gallery', async () => {
    const asset = {
      key: 'tenant-id/products/existing.webp',
      url: 'https://worker.arecofix.com.ar/public-assets/tenant-id/products/existing.webp',
    };
    mediaService.listTenantProductImages.mockResolvedValue({ assets: [asset], nextCursor: null, hasMore: false });

    await component.toggleBucketBrowser();
    expect(component.bucketAssets()).toEqual([asset]);

    component.selectBucketImage(asset);
    expect(component.images()).toEqual([{ url: asset.url, color: '' }]);
    expect(mediaService.listTenantProductImages).toHaveBeenCalledWith(null);
  });

  it('loads a later bucket page only when the server provides a cursor', async () => {
    mediaService.listTenantProductImages
      .mockResolvedValueOnce({
        assets: [{ key: 'tenant-id/products/one.webp', url: 'https://cdn.example/one.webp' }],
        nextCursor: 'page-2',
        hasMore: true,
      })
      .mockResolvedValueOnce({
        assets: [{ key: 'tenant-id/products/two.webp', url: 'https://cdn.example/two.webp' }],
        nextCursor: null,
        hasMore: false,
      });

    await component.toggleBucketBrowser();
    await component.loadMoreBucketImages();

    expect(mediaService.listTenantProductImages).toHaveBeenNthCalledWith(2, 'page-2');
    expect(component.bucketAssets()).toHaveLength(2);
    expect(component.bucketHasMore()).toBe(false);
  });

  describe('template integration', () => {
    it('never nests a form and uses a type="button" button to add URL images', async () => {
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('form')).toHaveLength(0);

      const input = root.querySelector<HTMLInputElement>('#product-image-url');
      const addButton = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
        button.textContent?.includes('Agregar URL')
      );

      expect(input).not.toBeNull();
      expect(addButton).toBeDefined();
      expect(addButton?.getAttribute('type')).toBe('button');

      input!.value = 'https://images.example.com/dom.webp';
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();

      addButton!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.images()).toEqual([{ url: 'https://images.example.com/dom.webp', color: '' }]);
      expect(component.imageUrlInput()).toBe('');
    });

    it('adds the URL image when pressing Enter in the URL field', async () => {
      const root: HTMLElement = fixture.nativeElement;
      const input = root.querySelector<HTMLInputElement>('#product-image-url');
      expect(input).not.toBeNull();

      input!.value = 'https://images.example.com/enter.webp';
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();

      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();

      expect(component.images()).toEqual([{ url: 'https://images.example.com/enter.webp', color: '' }]);
    });

    it('renders one card per image and updates the list after removing an image', () => {
      component.images.set([
        { url: 'https://images.example.com/one.webp', color: 'Rojo' },
        { url: 'https://images.example.com/two.webp', color: '' },
      ]);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('.image-item')).toHaveLength(2);

      component.removeImage(0);
      fixture.detectChanges();

      expect(component.images()).toEqual([
        { url: 'https://images.example.com/two.webp', color: '' },
      ]);
      expect(root.querySelectorAll('.image-item')).toHaveLength(1);
    });
  });
});
