import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ProductsStore } from './products.store';
import { ProductRepository } from '../../domain/repositories/product.repository';
import { Product } from '../../domain/entities/product.entity';
import { ProductsResponse } from '@app/public/products/interfaces';

describe('ProductsStore', () => {
  let store: ProductsStore;
  let findWithFilters: jest.Mock<Observable<ProductsResponse>, [Record<string, unknown>]>;
  let getById: jest.Mock<Observable<Product | null>, [string]>;
  let getTopSellers: jest.Mock<Observable<Product[]>, [number, string | undefined]>;

  const makeProduct = (id: string, overrides: Partial<Product> = {}): Product => ({
    id,
    name: `Producto ${id}`,
    slug: `producto-${id}`,
    price: 1000,
    category_id: null,
    stock: 4,
    is_featured: false,
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  const makeResponse = (products: Product[] = [makeProduct('p1')]): ProductsResponse =>
    ({
      data: products,
      items: products.length,
      pages: 1,
    }) as unknown as ProductsResponse;

  beforeEach(() => {
    findWithFilters = jest.fn();
    getById = jest.fn();
    getTopSellers = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        ProductsStore,
        {
          provide: ProductRepository,
          useValue: {
            findWithFilters,
            getById,
            getTopSellers,
          },
        },
      ],
    });
    store = TestBed.inject(ProductsStore);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('getProductsPage', () => {
    it('deduplicates in-flight list requests and shares the response', () => {
      const subject = new Subject<ProductsResponse>();
      findWithFilters.mockReturnValue(subject.asObservable());
      const results: ProductsResponse[] = [];

      store.getProductsPage({ _page: 1, _per_page: 20 }).subscribe((response) => results.push(response));
      store.getProductsPage({ _page: 1, _per_page: 20 }).subscribe((response) => results.push(response));

      expect(findWithFilters).toHaveBeenCalledTimes(1);
      expect(store.loading()).toBe(true);

      const response = makeResponse();
      subject.next(response);
      subject.complete();

      expect(results).toEqual([response, response]);
      expect(store.loading()).toBe(false);
    });

    it('distinguishes cache keys by query params and serves repeated requests from cache', () => {
      const response = makeResponse();
      findWithFilters.mockReturnValue(of(response));

      let firstResult: ProductsResponse | undefined;
      let secondResult: ProductsResponse | undefined;
      let cachedResult: ProductsResponse | undefined;

      store.getProductsPage({ category_id: 'cat-1' }).subscribe((r) => (firstResult = r));
      store.getProductsPage({ category_id: 'cat-2' }).subscribe((r) => (secondResult = r));
      store.getProductsPage({ category_id: 'cat-1' }).subscribe((r) => (cachedResult = r));

      expect(findWithFilters).toHaveBeenCalledTimes(2);
      expect(firstResult).toEqual(response);
      expect(secondResult).toEqual(response);
      expect(cachedResult).toEqual(response);
      expect(store.loading()).toBe(false);
    });

    it('refetches after the list cache TTL expires', () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      findWithFilters.mockReturnValue(of(makeResponse()));

      store.getProductsPage({}).subscribe();
      expect(findWithFilters).toHaveBeenCalledTimes(1);

      nowSpy.mockReturnValue(1_000_000 + 5 * 60 * 1000 + 1);
      store.getProductsPage({}).subscribe();

      expect(findWithFilters).toHaveBeenCalledTimes(2);
    });

    it('tracks loading with a counter across concurrent list and detail requests', () => {
      const listSubject = new Subject<ProductsResponse>();
      const detailSubject = new Subject<Product | null>();
      findWithFilters.mockReturnValue(listSubject.asObservable());
      getById.mockReturnValue(detailSubject.asObservable());
      const product = makeProduct('p1');

      store.getProductsPage({}).subscribe();
      store.getProductDetail('p1').subscribe();
      expect(store.loading()).toBe(true);

      listSubject.next(makeResponse([product]));
      listSubject.complete();
      expect(store.loading()).toBe(true);

      detailSubject.next(product);
      detailSubject.complete();
      expect(store.loading()).toBe(false);
    });

    it('sets the error signal, resets loading and allows retrying after a failure', () => {
      const error = new Error('network down');
      findWithFilters.mockReturnValueOnce(throwError(() => error));

      let receivedError: unknown;
      store.getProductsPage({}).subscribe({ error: (err: unknown) => (receivedError = err) });

      expect(receivedError).toBe(error);
      expect(store.error()).toBe('network down');
      expect(store.loading()).toBe(false);

      findWithFilters.mockReturnValueOnce(of(makeResponse()));
      store.getProductsPage({}).subscribe();

      expect(findWithFilters).toHaveBeenCalledTimes(2);
      expect(store.loading()).toBe(false);
    });

    it('uses a fallback error message for non-Error failures', () => {
      findWithFilters.mockReturnValueOnce(throwError(() => 'fallo'));

      store.getProductsPage({}).subscribe({ error: () => undefined });

      expect(store.error()).toBe('Error al obtener listado de productos.');
    });

    it('never caches a response started before clearCache', () => {
      const subject = new Subject<ProductsResponse>();
      findWithFilters.mockReturnValueOnce(subject.asObservable());
      const results: ProductsResponse[] = [];

      store.getProductsPage({}).subscribe((response) => results.push(response));
      store.clearCache();

      const response = makeResponse();
      subject.next(response);
      subject.complete();
      expect(results).toEqual([response]);

      const freshResponse = makeResponse([makeProduct('p2')]);
      findWithFilters.mockReturnValueOnce(of(freshResponse));
      let freshResult: ProductsResponse | undefined;
      store.getProductsPage({}).subscribe((r) => (freshResult = r));

      expect(findWithFilters).toHaveBeenCalledTimes(2);
      expect(freshResult).toEqual(freshResponse);
    });
  });

  describe('getProductDetail', () => {
    it('deduplicates in-flight detail requests and caches the result', () => {
      const subject = new Subject<Product | null>();
      getById.mockReturnValue(subject.asObservable());
      const product = makeProduct('p1');
      const results: Array<Product | null> = [];

      store.getProductDetail('p1').subscribe((p) => results.push(p));
      store.getProductDetail('p1').subscribe((p) => results.push(p));

      expect(getById).toHaveBeenCalledTimes(1);
      subject.next(product);
      subject.complete();

      expect(results).toEqual([product, product]);

      let cached: Product | null | undefined;
      store.getProductDetail('p1').subscribe((p) => (cached = p));
      expect(getById).toHaveBeenCalledTimes(1);
      expect(cached).toEqual(product);
    });

    it('does not cache a null detail response', () => {
      getById.mockReturnValue(of(null));

      let first: Product | null | undefined;
      let second: Product | null | undefined;
      store.getProductDetail('missing').subscribe((p) => (first = p));
      store.getProductDetail('missing').subscribe((p) => (second = p));

      expect(first).toBeNull();
      expect(second).toBeNull();
      expect(getById).toHaveBeenCalledTimes(2);
    });

    it('refetches after invalidateDetail and after TTL expiry', () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(2_000_000);
      const product = makeProduct('p1');
      getById.mockReturnValue(of(product));

      store.getProductDetail('p1').subscribe();
      expect(getById).toHaveBeenCalledTimes(1);

      store.invalidateDetail('p1');
      store.getProductDetail('p1').subscribe();
      expect(getById).toHaveBeenCalledTimes(2);

      nowSpy.mockReturnValue(2_000_000 + 3 * 60 * 1000 + 1);
      store.getProductDetail('p1').subscribe();
      expect(getById).toHaveBeenCalledTimes(3);
    });

    it('sets error state and resets loading when detail loading fails', () => {
      const error = new Error('detail failed');
      getById.mockReturnValueOnce(throwError(() => error));

      let received: unknown;
      store.getProductDetail('p1').subscribe({ error: (err: unknown) => (received = err) });

      expect(received).toBe(error);
      expect(store.error()).toBe('detail failed');
      expect(store.loading()).toBe(false);

      getById.mockReturnValueOnce(throwError(() => 'fallo'));
      store.getProductDetail('p2').subscribe({ error: () => undefined });
      expect(store.error()).toBe('Error al obtener detalle de producto.');
    });
  });

  describe('getTopSellers', () => {
    it('forwards limit and branch id and manages loading state', () => {
      const subject = new Subject<Product[]>();
      getTopSellers.mockReturnValue(subject.asObservable());
      const products = [makeProduct('top-1')];
      let result: Product[] | undefined;

      store.getTopSellers(5, 'branch-1').subscribe((items) => (result = items));

      expect(getTopSellers).toHaveBeenCalledWith(5, 'branch-1');
      expect(store.loading()).toBe(true);

      subject.next(products);
      subject.complete();

      expect(result).toEqual(products);
      expect(store.loading()).toBe(false);
    });

    it('reports top-seller errors with a typed fallback message', () => {
      getTopSellers.mockReturnValueOnce(throwError(() => 'fallo'));

      store.getTopSellers().subscribe({ error: () => undefined });

      expect(store.error()).toBe('Error al obtener top sellers.');
      expect(store.loading()).toBe(false);
    });
  });

  describe('clearCache', () => {
    it('clears cached lists and details so the next request hits the repository', () => {
      const listResponse = makeResponse();
      const product = makeProduct('p1');
      findWithFilters.mockReturnValue(of(listResponse));
      getById.mockReturnValue(of(product));

      store.getProductsPage({}).subscribe();
      store.getProductDetail('p1').subscribe();
      expect(findWithFilters).toHaveBeenCalledTimes(1);
      expect(getById).toHaveBeenCalledTimes(1);

      store.clearCache();

      store.getProductsPage({}).subscribe();
      store.getProductDetail('p1').subscribe();
      expect(findWithFilters).toHaveBeenCalledTimes(2);
      expect(getById).toHaveBeenCalledTimes(2);
    });
  });
});
