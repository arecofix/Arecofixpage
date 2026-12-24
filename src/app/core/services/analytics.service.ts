import { Injectable, inject, PLATFORM_ID, OnDestroy, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { environment } from '@env/environment';

type PostHogClient = {
    init: (key: string, options: Record<string, unknown>) => void;
    identify: (userId: string, properties?: Record<string, unknown>) => void;
    capture: (eventName: string, properties?: Record<string, unknown>) => void;
    reset: () => void;
    get_distinct_id: () => string;
    get_session_id: () => string;
};

export interface AnalyticsCaptureOptions {
    /** Set to false to avoid sending the event to advertising pixels. */
    meta?: boolean;
}

interface PendingAnalyticsEvent {
    name: string;
    properties: Record<string, unknown>;
    meta: boolean;
}

let posthogInstance: PostHogClient | null = null;

@Injectable({
    providedIn: 'root'
})
export class AnalyticsService implements OnDestroy {
    private platformId = inject(PLATFORM_ID);
    private router = inject(Router);
    private destroyRef = inject(DestroyRef);
    private isBrowser = isPlatformBrowser(this.platformId);
    private posthogInitialized = false;
    private posthogInitStarted = false;
    private pendingEvents: PendingAnalyticsEvent[] = [];
    private lastPageView = { key: '', at: 0 };
    private lastPostHogPageLocation = '';
    private readonly analyticsReadyHandler = () => this.flushPending();
    private interactionStart: (() => void) | null = null;
    private initTimeoutId: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        if (this.isBrowser) {
            window.addEventListener('arecofix:analytics-ready', this.analyticsReadyHandler);

            // Defer analytics initialization until first interaction or idle fallback (Improves LCP, FCP & TBT)
            let initialized = false;
            const start = () => {
                if (initialized) return;
                initialized = true;
                void this.initPostHog();
                this.initGoogleAnalytics();
                this.initMetaPixel();
            };
            this.interactionStart = start;
            ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((evt) => {
                window.addEventListener(evt, start, { once: true, passive: true });
            });
            this.initTimeoutId = setTimeout(start, 6000);
        }
        this.setupRouterTracking();
    }

    ngOnDestroy(): void {
        if (!this.isBrowser || typeof window === 'undefined') return;
        window.removeEventListener('arecofix:analytics-ready', this.analyticsReadyHandler);
        if (this.initTimeoutId !== null) {
            clearTimeout(this.initTimeoutId);
            this.initTimeoutId = null;
        }
        if (this.interactionStart) {
            ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((evt) => {
                window.removeEventListener(evt, this.interactionStart as () => void);
            });
            this.interactionStart = null;
        }
    }

    private isPlaceholder(key: string | undefined | null): boolean {
        if (!key) return true;
        const normalized = key.toUpperCase();
        return normalized.includes('PLACEHOLDER') ||
               normalized.includes('YOUR_') ||
               normalized === 'TODO';
    }

    private setupRouterTracking() {
        if (!this.isBrowser) return;
        this.router.events.pipe(
            filter((event): event is NavigationEnd => event instanceof NavigationEnd),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(() => {
            this.trackPageView();
        });
    }

    private isAnalyticsReady(): boolean {
        if (typeof window === 'undefined') return false;
        const win = window as unknown as Record<string, unknown>;
        return Boolean(win['__arecofix_analytics_ready__']) ||
            typeof window.gtag === 'function' ||
            typeof window.fbq === 'function';
    }

    private async initPostHog() {
        if (typeof window === 'undefined' || this.posthogInitStarted) return;

        // Never run third-party tracking scripts on admin panel or local dev
        if (
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.pathname.includes('/admin')
        ) {
            return;
        }

        if (environment.posthogKey && !this.isPlaceholder(environment.posthogKey)) {
            this.posthogInitStarted = true;
            try {
                const host = environment.posthogHost || 'https://us.i.posthog.com';

                const ph = await import('posthog-js');
                posthogInstance = (ph.default || ph) as unknown as PostHogClient;

                posthogInstance.init(environment.posthogKey as string, {
                    api_host: host,
                    person_profiles: 'identified_only',
                    autocapture: false,
                    capture_dead_clicks: false,
                    disable_session_recording: true,
                    advanced_disable_decide: true,
                    disable_external_dependency_loading: true,
                    capture_pageview: false,
                    persistence: 'localStorage+cookie',
                    request_batching: true
                });
                this.posthogInitialized = true;
                this.captureCurrentPageInPostHog();
            } catch (err) {
                // PostHog blocked or failed to load - fail silently
            }
        }
    }

    private initGoogleAnalytics() {
        // GTAG initialization logic can go here if needed dynamically,
        // but typically we target the global gtag function if loaded via index.html
        // For clean architecture, we'll keep the script loading in index.html but wrap the usage here.
    }

    private initMetaPixel() {
        // Pixel initialization - we call the global fbq if available
    }

    private isAnalyticsBlocked(): boolean {
        if (!this.isBrowser) return true;
        return typeof window !== 'undefined' && (Boolean(window.__arecofix_adblock) || Boolean((window as unknown as Record<string, unknown>)['ga-disable-G-N7DQDV8MED']));
    }

    identify(userId: string, properties: Record<string, unknown> = {}) {
        if (this.isBrowser) {
            if (this.posthogInitialized && posthogInstance) {
                try { posthogInstance.identify(userId, properties); } catch (e) {}
            }
            if (!this.isAnalyticsBlocked() && window.gtag) {
                try {
                    window.gtag('set', 'user_properties', properties);
                } catch {
                    // Silently ignore if blocked by client
                }
            }
        }
    }

    capture(
        eventName: string,
        properties: Record<string, unknown> = {},
        options: AnalyticsCaptureOptions = {}
    ) {
        if (!this.isBrowser || this.isAnalyticsBlocked()) return;

        const metaAllowed = options.meta !== false && eventName !== 'production_error';
        const event: PendingAnalyticsEvent = {
            name: eventName,
            properties: { ...properties },
            meta: metaAllowed,
        };

        if (!this.isAnalyticsReady()) {
            this.enqueue(event);
            return;
        }

        this.sendCapturedEvent(event);
    }

    trackPageView() {
        if (!this.isBrowser || this.isAnalyticsBlocked()) return;

        const page = this.buildPageView();
        const now = Date.now();
        if (this.lastPageView.key === page.key && now - this.lastPageView.at < 1000) {
            return;
        }
        this.lastPageView = { key: page.key, at: now };

        if (!this.isAnalyticsReady()) {
            this.enqueue({
                name: 'page_view',
                properties: page.properties,
                meta: true,
            });
            return;
        }

        this.dispatchPageView(page.properties);
    }

    private buildPageView(): { key: string; properties: Record<string, unknown> } {
        const location = window.location;
        const pageLocation = location.href;
        const pagePath = `${location.pathname}${location.search}`;
        return {
            key: pageLocation,
            properties: {
                // page_location keeps query params (UTMs included) so GA4 can attribute the landing/session.
                page_location: pageLocation,
                page_path: pagePath,
                page_title: typeof document !== 'undefined' ? document.title : '',
            },
        };
    }

    private dispatchPageView(properties: Record<string, unknown>) {
        if (this.isAnalyticsBlocked()) return;

        const locationKey = String(properties['page_location'] || '');
        if (this.posthogInitialized && posthogInstance && this.lastPostHogPageLocation !== locationKey) {
            this.lastPostHogPageLocation = locationKey;
            try { posthogInstance.capture('$pageview', properties); } catch (e) {}
        }

        if (window.gtag && typeof window.gtag === 'function') {
            try {
                window.gtag('event', 'page_view', properties);
            } catch {
                // Silently ignore if blocked by client
            }
        }

        if (window.fbq && typeof window.fbq === 'function') {
            try {
                window.fbq('track', 'PageView');
            } catch {
                // Silently ignore if blocked by client
            }
        }
    }

    private captureCurrentPageInPostHog(): void {
        if (!this.posthogInitialized || !posthogInstance || this.isAnalyticsBlocked()) return;
        const page = this.buildPageView();
        if (this.lastPostHogPageLocation === page.key) return;
        this.lastPostHogPageLocation = page.key;
        try { posthogInstance.capture('$pageview', page.properties); } catch (e) {}
    }

    private sendCapturedEvent(event: PendingAnalyticsEvent): void {
        if (this.isAnalyticsBlocked()) return;

        if (this.posthogInitialized && posthogInstance) {
            try { posthogInstance.capture(event.name, event.properties); } catch (e) {}
        }

        if (window.gtag && typeof window.gtag === 'function') {
            try {
                window.gtag('event', event.name, event.properties);
            } catch {
                // Silently ignore if blocked by client
            }
        }

        if (event.meta && window.fbq && typeof window.fbq === 'function') {
            try {
                window.fbq('track', event.name, event.properties);
            } catch {
                // Silently ignore if blocked by client
            }
        }
    }

    private enqueue(event: PendingAnalyticsEvent): void {
        if (event.name === 'page_view') {
            this.pendingEvents = this.pendingEvents.filter((queued) => queued.name !== 'page_view');
        }
        this.pendingEvents.push(event);
        if (this.pendingEvents.length > 100) {
            this.pendingEvents.shift();
        }
    }

    private flushPending(): void {
        if (!this.isAnalyticsReady() && !this.isAnalyticsBlocked()) return;
        const queued = this.pendingEvents.splice(0);
        if (this.isAnalyticsBlocked()) return;

        for (const event of queued) {
            if (event.name === 'page_view') {
                this.dispatchPageView(event.properties);
            } else {
                this.sendCapturedEvent(event);
            }
        }
    }

    reset() {
        if (this.isBrowser) {
            if (this.posthogInitialized && posthogInstance) {
                try { posthogInstance.reset(); } catch (e) {}
            }
        }
    }

    isEnabled(): boolean {
        return this.isBrowser;
    }

    getDistinctId(): string {
        return this.isBrowser && this.posthogInitialized && posthogInstance ? posthogInstance.get_distinct_id() : '';
    }

    getSessionId(): string {
        return this.isBrowser && this.posthogInitialized && posthogInstance ? posthogInstance.get_session_id() : '';
    }
}
