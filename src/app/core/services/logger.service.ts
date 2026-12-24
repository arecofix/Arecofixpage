import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AnalyticsService } from './analytics.service';

export interface LogErrorOptions {
    /** Short, non-PII label describing where the error was caught. */
    source?: string;
    /** Marks unhandled/crash-level failures. */
    fatal?: boolean;
}

interface NormalizedError {
    message: string;
    context: string;
    stack: string;
    statusCode: number;
    source: string;
    fatal: boolean;
}

/**
 * Logger Service
 * Replaces console.log with environment-aware logging
 * Only logs in development mode
 */
@Injectable({
    providedIn: 'root'
})
export class LoggerService {
    private readonly isProduction = environment.production;
    private readonly analytics = inject(AnalyticsService);

    private static readonly DEDUPE_WINDOW_MS = 60_000;
    private static readonly MAX_EVENTS_PER_WINDOW = 30;
    private static readonly MAX_TELEMETRY_TEXT = 100;
    private static readonly MAX_SEEN_FINGERPRINTS = 100;

    private readonly seenFingerprints = new Map<string, number>();
    private windowStartedAt = 0;
    private eventsInWindow = 0;

    /**
     * Log debug information (only in development)
     */
    debug(message: string, data?: unknown): void {
        if (!this.isProduction) {
            console.log(`[DEBUG] ${message}`, data || '');
        }
    }

    /**
     * Log informational messages
     */
    info(message: string, data?: unknown): void {
        if (!this.isProduction) {
            console.info(`[INFO] ${message}`, data || '');
        }
    }

    /**
     * Log warnings (shown in all environments)
     */
    warn(message: string, data?: unknown): void {
        console.warn(`[WARN] ${message}`, data || '');
    }

    /**
     * Log errors (shown in all environments). In production only real,
     * deduplicated and sanitized errors are sent as `production_error`.
     */
    error(message: string, error?: unknown, options: LogErrorOptions = {}): void {
        console.error(`[ERROR] ${message}`, error || '');

        if (!this.isProduction) return;

        const normalized = this.normalizeError(message, error, options);
        if (this.isExpectedNoise(normalized)) return;

        const pagePath = this.getCurrentPagePath();
        const stackHash = this.hashStack(normalized.stack || `${normalized.message}|${normalized.statusCode}`);
        const fingerprint = `${normalized.message}|${normalized.statusCode}|${stackHash}|${pagePath}`;
        if (!this.shouldEmit(fingerprint)) return;

        const properties = {
            // Legacy field kept for existing dashboards, now sanitized and bounded.
            message: this.sanitizeText(normalized.context, LoggerService.MAX_TELEMETRY_TEXT),
            error_message: this.sanitizeText(normalized.message, LoggerService.MAX_TELEMETRY_TEXT),
            error_source: this.sanitizeText(normalized.source, 40),
            error_stack_hash: stackHash,
            page_path: this.sanitizeText(pagePath, LoggerService.MAX_TELEMETRY_TEXT),
            status_code: normalized.statusCode,
            is_fatal: normalized.fatal,
        };

        // Errors must never be forwarded to advertising pixels (Meta Pixel).
        this.analytics.capture('production_error', properties, { meta: false });
    }

    /**
     * Log performance metrics
     */
    performance(label: string, duration: number): void {
        if (!this.isProduction) {
            console.log(`[PERF] ${label}: ${duration}ms`);
        }
    }

    /**
     * Create a performance timer
     */
    startTimer(label: string): () => void {
        const start = performance.now();
        return () => {
            const duration = performance.now() - start;
            this.performance(label, duration);
        };
    }

    private normalizeError(message: string, error: unknown, options: LogErrorOptions): NormalizedError {
        const objectError = error && typeof error === 'object' ? error as Record<string, unknown> : null;
        const isError = error instanceof Error;

        let errorMessage = '';
        if (isError) {
            errorMessage = error.message;
        } else if (objectError && typeof objectError['message'] === 'string') {
            errorMessage = objectError['message'];
        } else if (error !== undefined && error !== null) {
            try {
                errorMessage = typeof error === 'string' ? error : JSON.stringify(error);
            } catch {
                errorMessage = String(error);
            }
        }
        if (!errorMessage) errorMessage = message;

        let stack = '';
        if (isError && error.stack) {
            stack = error.stack;
        } else if (objectError && typeof objectError['stack'] === 'string') {
            stack = objectError['stack'];
        }

        let statusCode = 0;
        const statusCandidate = objectError?.['status'] ?? objectError?.['statusCode'];
        if (typeof statusCandidate === 'number' && Number.isFinite(statusCandidate)) {
            statusCode = statusCandidate;
        }

        const source = options.source || this.inferSource(objectError, statusCode);

        return {
            message: errorMessage,
            context: message,
            stack,
            statusCode,
            source,
            fatal: options.fatal === true,
        };
    }

    private inferSource(error: Record<string, unknown> | null, statusCode: number): string {
        if (statusCode > 0 || (error && 'url' in error && 'status' in error)) return 'http';
        if (error && typeof error['code'] === 'string' && ('details' in error || 'hint' in error)) {
            return 'supabase';
        }
        if (error && typeof error['name'] === 'string' && error['name'] !== 'Error') {
            return String(error['name']).toLowerCase();
        }
        return 'client';
    }

    private isExpectedNoise(error: NormalizedError): boolean {
        const text = `${error.context} ${error.message}`.toLowerCase();

        const authNoise = [
            'invalid refresh token',
            'refresh token not found',
            'refresh_token',
            'error refreshing session',
            'failed to refresh',
            'token is expired',
            'invalid jwt',
            'jwt expired',
            'jwseerror',
            'invalid number of parts',
            'authapierror',
            'authsessionmissing',
            'pgrst301',
        ];
        if (authNoise.some((token) => text.includes(token))) return true;

        const chunkNoise = [
            'loading chunk',
            'failed to fetch dynamically imported module',
            'loading css chunk',
            'expected a javascript-or-wasm module script',
            'mime type of "text/html"',
            'chunkloaderror',
        ];
        if (chunkNoise.some((token) => text.includes(token))) return true;

        if (text.includes('resizeobserver loop')) return true;

        if (/\baborterror\b|the user aborted a request|signal is aborted/.test(text)) return true;

        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline && /(failed to fetch|networkerror|network request failed|load failed|no internet|fetch timeout|err_internet_disconnected)/.test(text)) {
            return true;
        }

        return false;
    }

    private shouldEmit(fingerprint: string): boolean {
        const now = Date.now();
        if (now - this.windowStartedAt >= LoggerService.DEDUPE_WINDOW_MS) {
            this.windowStartedAt = now;
            this.eventsInWindow = 0;
        }

        if (this.eventsInWindow >= LoggerService.MAX_EVENTS_PER_WINDOW) {
            return false;
        }

        const lastSentAt = this.seenFingerprints.get(fingerprint);
        if (lastSentAt !== undefined && now - lastSentAt < LoggerService.DEDUPE_WINDOW_MS) {
            return false;
        }

        if (this.seenFingerprints.size >= LoggerService.MAX_SEEN_FINGERPRINTS) {
            for (const [key, sentAt] of this.seenFingerprints) {
                if (now - sentAt >= LoggerService.DEDUPE_WINDOW_MS) {
                    this.seenFingerprints.delete(key);
                }
            }
            if (this.seenFingerprints.size >= LoggerService.MAX_SEEN_FINGERPRINTS) {
                const oldestKey = this.seenFingerprints.keys().next().value;
                if (oldestKey) this.seenFingerprints.delete(oldestKey);
            }
        }

        this.seenFingerprints.set(fingerprint, now);
        this.eventsInWindow++;
        return true;
    }

    private getCurrentPagePath(): string {
        if (typeof window === 'undefined') return '';
        return window.location?.pathname || '';
    }

    private sanitizeText(value: string, maxLength: number): string {
        const sanitized = String(value || '')
            .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
            .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[jwt]')
            .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
            .replace(/((?:access_token|refresh_token|token|apikey|api_key|password|secret)=)[^&\s]+/gi, '$1[redacted]')
            .replace(/\+?\d[\d\s().-]{6,}\d/g, '[phone]')
            .replace(/\s+/g, ' ')
            .trim();

        if (sanitized.length <= maxLength) return sanitized;
        return `${sanitized.slice(0, Math.max(0, maxLength - 3))}...`;
    }

    private hashStack(value: string): string {
        let hash = 0x811c9dc5;
        for (let i = 0; i < value.length; i++) {
            hash ^= value.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }
        return (hash >>> 0).toString(16).padStart(8, '0');
    }
}
