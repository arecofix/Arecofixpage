import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError } from 'rxjs/operators';
import { throwError } from 'rxjs';
import { NotificationService } from '../services/notification.service';
import { LoggerService } from '../services/logger.service';
import { markErrorHandled } from '../errors/handled-error.util';

/** Avoids duplicated toasts when several parallel requests fail at once. */
let lastErrorToast = { message: '', at: 0 };
const TOAST_DEDUPE_MS = 3000;

/** Test-only helper that isolates the module-level dedupe window between specs. */
export function resetGlobalErrorToastDedupe(): void {
  lastErrorToast = { message: '', at: 0 };
}

/**
 * Global HTTP Interceptor (Funcional Angular 15+)
 * Captura y estandariza errores que pudiesen escapar a Supabase (ej: pagos, websockets, apis externas)
 */
export const globalErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const notification = inject(NotificationService);
  const logger = inject(LoggerService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Avoid showing global notification and error logs for silent fire-and-forget endpoints or services with local fallback
      const silentEndpoints = ['/functions/v1/send-whatsapp', '/functions/v1/create-employee', '/api/admin/dashboard', '/api/logs'];
      const isSilent = silentEndpoints.some(endpoint => req.url.includes(endpoint));

      // 401 means the session is expired/rotated. AuthService + SupabaseService
      // recover the session silently; toasting here produced duplicated or
      // misleading "session expired" messages (very noticeable on mobile).
      if (error.status === 401) {
        logger.warn(`[Auth] 401 interceptado para ${req.url}. La sesión se recupera globalmente.`);
        markErrorHandled(error);
        return throwError(() => error);
      }

      markErrorHandled(error);

      if (!isSilent) {
        logger.error(`Error HTTP interceptado: ${req.url}`, error, { source: 'http_interceptor' });

        // Manejo específico si el error viene con un payload estructurado
        let errorMsg = 'Error en el servidor o red.';
        if (error.error && error.error.message) {
          errorMsg = error.error.message;
        } else if (error.status === 403) {
          errorMsg = 'No tienes permisos suficientes.';
        } else if (error.status >= 500) {
          errorMsg = 'Fallo crítico en el servidor de destino.';
        }

        const now = Date.now();
        if (lastErrorToast.message !== errorMsg || now - lastErrorToast.at > TOAST_DEDUPE_MS) {
          lastErrorToast = { message: errorMsg, at: now };
          notification.showError(errorMsg);
        }
      } else {
        logger.warn(`[SilentEndpoint] Error HTTP suprimido para ${req.url}: ${error.statusText || error.message}`);
      }

      // Relanzar para que lo atrape y registre el caller
      return throwError(() => error);
    })
  );
};
