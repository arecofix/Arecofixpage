import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let routerEvents: Subject<NavigationEnd>;
  let gtag: jest.Mock;
  let fbq: jest.Mock;
  const originalUrl = window.location.href;

  beforeEach(() => {
    jest.useFakeTimers();
    delete (window as unknown as Record<string, unknown>)['gtag'];
    delete (window as unknown as Record<string, unknown>)['fbq'];
    delete (window as unknown as Record<string, unknown>)['__arecofix_analytics_ready__'];
    delete (window as unknown as Record<string, unknown>)['__arecofix_adblock'];
    delete (window as unknown as Record<string, unknown>)['ga-disable-G-N7DQDV8MED'];
    window.history.replaceState({}, '', '/');

    routerEvents = new Subject<NavigationEnd>();
    gtag = jest.fn();
    fbq = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Router, useValue: { events: routerEvents.asObservable() } },
      ],
    });
    service = TestBed.inject(AnalyticsService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.useRealTimers();
    window.history.replaceState({}, '', originalUrl);
  });

  function markReady(): void {
    (window as unknown as Record<string, unknown>)['gtag'] = gtag;
    (window as unknown as Record<string, unknown>)['fbq'] = fbq;
    (window as unknown as Record<string, unknown>)['__arecofix_analytics_ready__'] = true;
    window.dispatchEvent(new CustomEvent('arecofix:analytics-ready'));
  }

  it('queues events until analytics is ready and flushes them once', () => {
    service.capture('generate_lead', { form_name: 'contact' });

    expect(gtag).not.toHaveBeenCalled();

    markReady();

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith('event', 'generate_lead', { form_name: 'contact' });
  });

  it('never sends production_error to Meta Pixel, while allowing generate_lead', () => {
    (window as unknown as Record<string, unknown>)['gtag'] = gtag;
    (window as unknown as Record<string, unknown>)['fbq'] = fbq;
    (window as unknown as Record<string, unknown>)['__arecofix_analytics_ready__'] = true;

    service.capture('production_error', { error_message: 'boom' });
    expect(gtag).toHaveBeenCalledWith('event', 'production_error', { error_message: 'boom' });
    expect(fbq).not.toHaveBeenCalled();

    service.capture('generate_lead', { form_name: 'home_quote' });
    expect(fbq).toHaveBeenCalledWith('track', 'generate_lead', { form_name: 'home_quote' });
  });

  it('coalesces queued page_view events and keeps only the latest URL', () => {
    window.history.replaceState({}, '', '/cursos?utm_source=first');
    service.trackPageView();
    window.history.replaceState({}, '', '/cursos?utm_source=second');
    service.trackPageView();

    markReady();

    expect(gtag).toHaveBeenCalledTimes(1);
    const [, eventName, properties] = gtag.mock.calls[0];
    expect(eventName).toBe('page_view');
    expect(properties.page_path).toBe('/cursos?utm_source=second');
  });

  it('sends one page_view per URL with UTM-preserving page_location and dedupes rapid duplicates', () => {
    (window as unknown as Record<string, unknown>)['gtag'] = gtag;
    (window as unknown as Record<string, unknown>)['fbq'] = fbq;
    (window as unknown as Record<string, unknown>)['__arecofix_analytics_ready__'] = true;
    window.history.replaceState({}, '', '/cursos?utm_source=instagram&utm_campaign=academia');
    const url = '/cursos?utm_source=instagram&utm_campaign=academia';

    routerEvents.next(new NavigationEnd(1, url, url));
    routerEvents.next(new NavigationEnd(2, url, url));

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith(
      'event',
      'page_view',
      expect.objectContaining({
        page_location: expect.stringContaining('utm_source=instagram'),
        page_path: url,
        page_title: document.title,
      }),
    );
    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith('track', 'PageView');
  });

  it('does not emit when analytics is blocked by an adblocker', () => {
    (window as unknown as Record<string, unknown>)['__arecofix_adblock'] = true;

    service.capture('generate_lead', { form_name: 'contact' });

    markReady();

    expect(gtag).not.toHaveBeenCalled();
    expect(fbq).not.toHaveBeenCalled();
  });
});
