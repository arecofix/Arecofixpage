import { ErrorHandler, Injectable, inject, Injector } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { LoggerService } from '../services/logger.service';
import { NotificationService } from '../services/notification.service';
import { isErrorHandled } from './handled-error.util';
import {
    ApplicationError,
    ValidationError,
    AuthenticationError,
    AuthorizationError,
    NotFoundError,
    DatabaseError,
    NetworkError
} from './application.error';

/**
 * Global Error Handler
 * Catches all unhandled errors in the application
 */
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
    private logger = inject(LoggerService);
    private notification = inject(NotificationService);
    private injector = inject(Injector);

    private static readonly TOAST_DEDUPE_MS = 3000;
    private lastToast = { key: '', at: 0 };

    /**
     * Shows a toast unless the exact same message was already shown a moment ago.
     * Interceptors and callers frequently report the same failure twice.
     */
    private notifyOnce(type: 'error' | 'info', message: string): void {
        const key = `${type}:${message}`;
        const now = Date.now();
        if (this.lastToast.key === key && now - this.lastToast.at < GlobalErrorHandler.TOAST_DEDUPE_MS) {
            return;
        }
        this.lastToast = { key, at: now };
        if (type === 'info') {
            this.notification.showInfo(message);
        } else {
            this.notification.showError(message);
        }
    }

    /**
     * Session/token noise is expected after expired or rotated refresh tokens.
     * AuthService/SupabaseService already recover silently; showing a generic
     * error toast here is what made the mobile app look "always broken".
     */
    private isAuthNoise(error: unknown, errorString: string): boolean {
        if (error instanceof HttpErrorResponse && error.status === 401) return true;

        const tokens = [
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
        return tokens.some((token) => errorString.includes(token));
    }

    handleError(error: unknown): void {
        const errorObject = error && typeof error === 'object'
            ? error as { message?: unknown }
            : null;
        const errorString = String(errorObject?.message || error || '').toLowerCase();

        // 0. Auth/session failures are recovered by the auth layer, never toasted here
        if (this.isAuthNoise(error, errorString)) {
            this.logger.warn('Session/token error handled silently by the auth layer', errorString);
            return;
        }

        // 1. Detect Chunk Loading Errors (Common after new deploys in idle sessions)
        if (
            errorString.includes('loading chunk') || 
            errorString.includes('failed to fetch dynamically imported module') || 
            errorString.includes('loading css chunk') ||
            errorString.includes('expected a javascript-or-wasm module script') ||
            errorString.includes('mime type of "text/html"')
        ) {
            this.handleChunkError();
            return;
        }

        // The HTTP interceptor already logged and notified for handled requests.
        if (error instanceof HttpErrorResponse && isErrorHandled(error)) {
            if (error.status === 404) this.redirectToNotFound();
            return;
        }

        // Log the error once
        this.logger.error('Unhandled error occurred', error, {
            source: 'global_error_handler',
            fatal: true,
        });

        // Handle different error types
        if (error instanceof HttpErrorResponse) {
            this.handleHttpError(error);
        } else if (error instanceof ApplicationError) {
            this.handleApplicationError(error);
        } else {
            this.handleUnknownError();
        }
    }

    /**
     * Handles fatal chunk loading errors by forcing a clean reload
     */
    private handleChunkError(): void {
        this.logger.warn('Chunk loading error detected. Forcing application reload...');
        
        const message = 'Se ha detectado una nueva versión de la aplicación. Cargando actualizaciones...';
        this.notifyOnce('info', message);
        
        // Wait a bit for the notification to be seen before reloading
        setTimeout(() => {
            if (typeof window !== 'undefined') {
                window.location.reload();
            }
        }, 1500);
    }

    /**
     * Handle HTTP errors
     */
    private handleHttpError(error: HttpErrorResponse): void {
        let message: string;

        switch (error.status) {
            case 0:
                message = 'No se pudo conectar al servidor. Verifica tu conexión a internet.';
                break;
            case 400:
                message = 'Solicitud inválida. Por favor verifica los datos ingresados.';
                break;
            case 401:
                message = 'Sesión expirada. Por favor inicia sesión nuevamente.';
                break;
            case 403:
                message = 'No tienes permisos para realizar esta acción.';
                break;
            case 404:
                message = 'El recurso solicitado no fue encontrado.';
                this.redirectToNotFound();
                break;
            case 500:
                message = 'Error del servidor. Por favor intenta nuevamente más tarde.';
                break;
            case 503:
                message = 'Servicio no disponible. Por favor intenta más tarde.';
                break;
            default:
                message = `Error inesperado (${error.status}). Por favor intenta nuevamente.`;
        }

        this.notifyOnce('error', message);
    }

    /**
     * Handle application-specific errors
     */
    private handleApplicationError(error: ApplicationError): void {
        let message: string;

        if (error instanceof ValidationError) {
            message = error.message || 'Los datos ingresados no son válidos.';
        } else if (error instanceof AuthenticationError) {
            message = 'Error de autenticación. Por favor inicia sesión nuevamente.';
        } else if (error instanceof AuthorizationError) {
            message = 'No tienes permisos para realizar esta acción.';
        } else if (error instanceof NotFoundError) {
            message = error.message;
        } else if (error instanceof DatabaseError) {
            message = 'Error al acceder a la base de datos. Por favor intenta nuevamente.';
        } else if (error instanceof NetworkError) {
            message = 'Error de conexión. Verifica tu internet e intenta nuevamente.';
        } else {
            message = error.message || 'Ocurrió un error inesperado.';
        }

        this.notifyOnce('error', message);
    }

    private redirectToNotFound(): void {
        try {
            // Handle async injection of Router to avoid circular dependencies in ErrorHandler
            import('@angular/router').then(m => {
                const r = this.injector.get(m.Router);
                r.navigate(['/404'], { skipLocationChange: true });
            });
        } catch (e) {}
    }

    /**
     * Handle unknown errors
     */
    private handleUnknownError(): void {
        const message = 'Ocurrió un error inesperado. Por favor intenta nuevamente.';
        this.notifyOnce('error', message);
    }
}
