import { TestBed } from '@angular/core/testing';
import { LoggerService } from './logger.service';
import { AnalyticsService } from './analytics.service';
import { environment } from '../../../environments/environment';

describe('LoggerService production_error', () => {
  let service: LoggerService;
  let analytics: { capture: jest.Mock };
  const originalProduction = environment.production;
  let consoleErrorSpy: jest.SpyInstance;
  let originalOnLine: PropertyDescriptor | undefined;

  beforeEach(() => {
    environment.production = true;
    analytics = { capture: jest.fn() };
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');

    TestBed.configureTestingModule({
      providers: [
        LoggerService,
        { provide: AnalyticsService, useValue: analytics },
      ],
    });
    service = TestBed.inject(LoggerService);
  });

  afterEach(() => {
    environment.production = originalProduction;
    consoleErrorSpy.mockRestore();
    if (originalOnLine) {
      Object.defineProperty(navigator, 'onLine', originalOnLine);
    } else {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    }
    jest.restoreAllMocks();
  });

  it('emits an enriched, non-PII production_error payload', () => {
    const error = Object.assign(new Error('permission denied for table course_lessons'), {
      status: 401,
    });

    service.error('Supabase fetch failed', error, { source: 'supabase_fetch', fatal: true });

    expect(analytics.capture).toHaveBeenCalledTimes(1);
    const [eventName, properties, options] = analytics.capture.mock.calls[0];
    expect(eventName).toBe('production_error');
    expect(options).toEqual({ meta: false });
    expect(properties).toMatchObject({
      error_message: 'permission denied for table course_lessons',
      error_source: 'supabase_fetch',
      status_code: 401,
      is_fatal: true,
      page_path: window.location.pathname,
    });
    expect(properties.error_stack_hash).toMatch(/^[0-9a-f]{8}$/);
    expect(properties.message).toBe('Supabase fetch failed');
  });

  it('deduplicates identical errors within the dedupe window', () => {
    const error = new Error('boom');

    service.error('Failed', error, { source: 'test' });
    service.error('Failed', error, { source: 'test' });

    expect(analytics.capture).toHaveBeenCalledTimes(1);
  });

  it('sanitizes email, tokens, JWTs and phone numbers before emitting', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlLXRlc3Q';
    const error = new Error(
      `contact test@example.com token=abc123456 Bearer secret.value ${jwt} phone 11 2596 0900`,
    );

    service.error('Failed for test@example.com', error, { source: 'test' });

    const properties = analytics.capture.mock.calls[0]?.[1];
    expect(properties.error_message).toContain('[email]');
    expect(properties.error_message).toContain('token=[redacted]');
    expect(properties.error_message).toContain('Bearer [redacted]');
    expect(properties.error_message).toContain('[jwt]');
    expect(properties.error_message).toContain('[phone]');
    expect(properties.error_message).not.toContain('test@example.com');
    expect(properties.error_message).not.toContain('abc123456');
    expect(properties.error_message).not.toContain('11 2596 0900');
    expect(String(properties.message)).not.toContain('test@example.com');
    expect(String(properties.error_message).length).toBeLessThanOrEqual(100);
  });

  it.each([
    'Invalid Refresh Token: Refresh Token Not Found',
    'JWSError: invalid JWT',
    'Loading chunk 42 failed',
    'Failed to fetch dynamically imported module: main.js',
    'ResizeObserver loop limit exceeded',
    'The user aborted a request',
  ])('filters expected noise: %s', (message) => {
    service.error('Noise', new Error(message));

    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it('filters fetch failures when the browser is explicitly offline', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    service.error('Network', new Error('Failed to fetch'));

    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it('does not emit in development mode', () => {
    environment.production = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        LoggerService,
        { provide: AnalyticsService, useValue: analytics },
      ],
    });
    const devService = TestBed.inject(LoggerService);

    devService.error('Dev error', new Error('boom'));

    expect(analytics.capture).not.toHaveBeenCalled();
  });
});
