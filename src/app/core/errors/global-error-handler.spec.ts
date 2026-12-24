import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { GlobalErrorHandler } from './global-error-handler';
import { markErrorHandled } from './handled-error.util';
import { LoggerService } from '../services/logger.service';
import { NotificationService } from '../services/notification.service';

/**
 * The mobile "always broken" banner was caused by this handler turning expected
 * auth/token failures into generic error toasts. These tests lock the contract:
 * auth noise is silent, real failures are shown exactly once.
 */
describe('GlobalErrorHandler', () => {
  let handler: GlobalErrorHandler;
  let notification: { showError: jest.Mock; showInfo: jest.Mock; showSuccess: jest.Mock; showWarning: jest.Mock };
  let logger: { error: jest.Mock; warn: jest.Mock; info: jest.Mock; log: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    notification = {
      showError: jest.fn(),
      showInfo: jest.fn(),
      showSuccess: jest.fn(),
      showWarning: jest.fn(),
    };
    logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn(), log: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        GlobalErrorHandler,
        { provide: LoggerService, useValue: logger },
        { provide: NotificationService, useValue: notification },
      ],
    });

    handler = TestBed.inject(GlobalErrorHandler);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('auth / token noise', () => {
    it('silences a 401 HttpErrorResponse (session is recovered by the auth layer)', () => {
      handler.handleError(new HttpErrorResponse({ status: 401, url: '/rest/v1/product_reviews' }));

      expect(notification.showError).not.toHaveBeenCalled();
      expect(notification.showInfo).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalled();
    });

    it.each([
      'Invalid Refresh Token: Refresh Token Not Found',
      'AuthApiError: 400: refresh_token_not_found',
      'JWSError: invalid JWT',
      'PGRST301: JWT expired',
      'AuthSessionMissingError',
    ])('silences token errors (%s)', (message) => {
      handler.handleError(new Error(message));

      expect(notification.showError).not.toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });
  });

  describe('real failures', () => {
    it('shows a server error toast once', () => {
      handler.handleError(new HttpErrorResponse({ status: 500, url: '/api/admin/dashboard/metrics' }));

      expect(notification.showError).toHaveBeenCalledTimes(1);
      expect(notification.showError).toHaveBeenCalledWith(
        'Error del servidor. Por favor intenta nuevamente más tarde.',
      );
    });

    it('does not duplicate the same toast inside the 3s window', () => {
      const error = new HttpErrorResponse({ status: 500, url: '/api/a' });

      handler.handleError(error);
      handler.handleError(new HttpErrorResponse({ status: 500, url: '/api/b' }));

      expect(notification.showError).toHaveBeenCalledTimes(1);
    });

    it('shows the toast again after the dedupe window', () => {
      handler.handleError(new HttpErrorResponse({ status: 500 }));
      jest.advanceTimersByTime(3100);
      handler.handleError(new HttpErrorResponse({ status: 500 }));

      expect(notification.showError).toHaveBeenCalledTimes(2);
    });

    it('reports connectivity failures with a specific message', () => {
      handler.handleError(new HttpErrorResponse({ status: 0 }));

      expect(notification.showError).toHaveBeenCalledWith(
        'No se pudo conectar al servidor. Verifica tu conexión a internet.',
      );
    });

    it('shows a generic message for unknown errors', () => {
      handler.handleError({ weird: true });

      expect(notification.showError).toHaveBeenCalledWith(
        'Ocurrió un error inesperado. Por favor intenta nuevamente.',
      );
    });

    it('does not log or toast an HTTP error already handled by the interceptor', () => {
      const error = new HttpErrorResponse({ status: 500, url: '/api/metrics' });
      markErrorHandled(error);

      handler.handleError(error);

      expect(logger.error).not.toHaveBeenCalled();
      expect(notification.showError).not.toHaveBeenCalled();
    });
  });

  describe('stale bundle recovery', () => {
    it('shows an info toast (not an error) and schedules a reload', () => {
      handler.handleError(new Error('Failed to fetch dynamically imported module: chunk-ABC.js'));

      expect(notification.showInfo).toHaveBeenCalledTimes(1);
      expect(notification.showError).not.toHaveBeenCalled();
      // The reload timer must not fire inside the test run
      expect(jest.getTimerCount()).toBeGreaterThan(0);
    });
  });
});
