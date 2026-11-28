import {
  ApplicationConfig,
  ErrorHandler,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
  APP_INITIALIZER,
  LOCALE_ID,
  isDevMode,
  inject,
} from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import {
  provideClientHydration,
  withEventReplay,
  withNoIncrementalHydration,
} from '@angular/platform-browser';
import {
  provideRouter,
  withInMemoryScrolling,
  TitleStrategy,
  withHashLocation,
} from '@angular/router';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import { registerLocaleData, IMAGE_CONFIG } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { AppTitleStrategy } from './core/strategies/app-title.strategy';

registerLocaleData(localeEsAr, 'es-AR');
import { routes } from './app.routes';
import { RouteReuseStrategy } from '@angular/router';
import { CustomRouteReuseStrategy } from './core/strategies/custom-route-reuse.strategy';
import { GlobalErrorHandler } from './core/errors/global-error-handler';
import { SupabaseService } from './core/services/supabase.service';
import { SUPABASE_CLIENT } from './core/di/supabase-token';
import { globalErrorInterceptor } from './core/interceptors/error.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { timeoutInterceptor } from './core/interceptors/timeout.interceptor';
import { guestSessionInterceptor } from './core/interceptors/guest-session.interceptor';
import { ProductRepository } from './features/products/domain/repositories/product.repository';
import { SupabaseProductRepository } from './features/products/infrastructure/repositories/supabase-product.repository';
import { FlaskProductRepository } from './features/products/infrastructure/repositories/flask-product.repository';
import { ProductStockRepository } from './features/products/domain/repositories/product-stock.repository';
import { SupabaseProductStockRepository } from './features/products/infrastructure/repositories/supabase-product-stock.repository';
import { PRODUCT_STOCK_REPOSITORY } from './core/di/tokens';
import { StockRepository } from './features/products/domain/repositories/stock.repository';
import { SupabaseStockRepository } from './features/products/infrastructure/repositories/supabase-stock.repository';
import { CategoryRepository } from './features/products/domain/repositories/category.repository';
import { SupabaseCategoryRepository } from './features/products/infrastructure/repositories/supabase-category.repository';
import { FlaskCategoryRepository } from './features/products/infrastructure/repositories/flask-category.repository';
import { BrandRepository } from './features/products/domain/repositories/brand.repository';
import { SupabaseBrandRepository } from './features/products/infrastructure/repositories/supabase-brand.repository';
import { FlaskBrandRepository } from './features/products/infrastructure/repositories/flask-brand.repository';
import { CustomerRepository } from './features/customers/domain/repositories/customer.repository';
import { SupabaseCustomerRepository } from './features/customers/infrastructure/repositories/supabase-customer.repository';
import { FlaskCustomerRepository } from './features/customers/infrastructure/repositories/flask-customer.repository';
import { RepairRepository } from './features/repairs/domain/repositories/repair.repository';
import { SupabaseRepairRepository } from './features/repairs/infrastructure/repositories/supabase-repair.repository';
import { FlaskRepairRepository } from './features/repairs/infrastructure/repositories/flask-repair.repository';
import { SupabaseAppServiceRepository } from './features/products/infrastructure/repositories/supabase-app-service.repository';
import { AppServiceRepository } from './features/products/domain/repositories/app-service.repository';
import { ServiceRepository } from './features/services/domain/repositories/service.repository';
import { SupabaseServiceRepository } from './features/services/infrastructure/repositories/supabase-service.repository';
import { ServiceBlockRepository } from './features/services/domain/repositories/service-block.repository';
import { SupabaseServiceBlockRepository } from './features/services/infrastructure/repositories/supabase-service-block.repository';
import { ServiceLeadRepository } from './features/services/domain/repositories/service-lead.repository';
import { SupabaseServiceLeadRepository } from './features/services/infrastructure/repositories/supabase-service-lead.repository';
import { AnalyticsRepository } from './features/analytics/domain/repositories/analytics.repository';
import { SupabaseAnalyticsRepository } from './features/analytics/infrastructure/repositories/supabase-analytics.repository';
import { UserProfileRepository } from './core/repositories/user-profile.repository';
import { SupabaseUserProfileRepository } from './core/infrastructure/repositories/supabase-user-profile.repository';
import { ICustomerDeviceRepository } from './features/devices/domain/repositories/customer-device.repository';
import { SupabaseCustomerDeviceRepository } from './features/devices/infrastructure/repositories/supabase-customer-device.repository';
import { OrderRepository } from './features/orders/domain/repositories/order.repository';
import { SupabaseOrderRepository } from './features/orders/infrastructure/repositories/supabase-order.repository';
import { FlaskOrderRepository } from './features/orders/infrastructure/repositories/flask-order.repository';
import { CartRepository } from './features/orders/domain/repositories/cart.repository';
import { SupabaseCartRepository } from './features/orders/infrastructure/repositories/supabase-cart.repository';
import { FinanceRepository } from './features/finance/domain/repositories/finance.repository';
import { SupabaseFinanceRepository } from './features/finance/infrastructure/repositories/supabase-finance.repository';
import { FlaskFinanceRepository } from './features/finance/infrastructure/repositories/flask-finance.repository';
import { ProductReviewBaseRepository } from './features/products/domain/repositories/product-review.repository';
import { SupabaseProductReviewRepository } from './features/products/infrastructure/repositories/supabase-product-review.repository';
import { InvoiceRepository } from './features/sales/domain/repositories/invoice.repository';
import { SupabaseInvoiceRepository } from './features/sales/infrastructure/repositories/supabase-invoice.repository';
import { CourseRepository } from './features/courses/domain/repositories/course.repository';
import { AcademyPaymentRepository } from './features/courses/domain/repositories/academy-payment.repository';
import { SupabaseAcademyPaymentRepository } from './features/courses/infrastructure/repositories/supabase-academy-payment.repository';
import { SupabaseCourseRepository } from './features/courses/infrastructure/repositories/supabase-course.repository';
import { NotificationBaseRepository } from './features/messages/domain/repositories/notification.repository';
import { SupabaseNotificationRepository } from './features/messages/infrastructure/repositories/supabase-notification.repository';
import { TenantService } from './core/services/tenant.service';
import { AccountRepository } from './features/accounts/domain/repositories/account.repository';
import { SupabaseAccountRepository } from './features/accounts/infrastructure/repositories/supabase-account.repository';
import { IEventBus } from './domain/events/event-bus.interface';
import { RxjsEventBusService } from './infrastructure/events/rxjs-event-bus.service';
import { CashMovementRepository } from './domain/repositories/cash-movement.repository';
import { SupabaseCashMovementRepository } from './infrastructure/repositories/supabase-cash-movement.repository';
import { SupplierRepository } from './domain/repositories/supplier.repository';
import { SupabaseSupplierRepository } from './features/customers/infrastructure/repositories/supabase-supplier.repository';

const isTauri =
  typeof window !== 'undefined' &&
  (!!(window as any)['__TAURI_INTERNALS__'] || !!(window as any)['__TAURI__']);

const isBrowser = typeof document !== 'undefined';
const hasServerHydration = !isBrowser || (
  !isTauri && (
    !!document.querySelector('[ng-server-context]') || 
    !!document.getElementById('ng-state')
  )
);

export const appConfig: ApplicationConfig = {
  providers: [
    {
      provide: IMAGE_CONFIG,
      useValue: {
        domains: ['db.arecofix.com.ar', 'jftiyfnnaogmgvksgkbn.supabase.co', 'lh3.googleusercontent.com', 'avatars.githubusercontent.com', 'platform-lookaside.fbsbx.com'],
      },
    },
    // Locale provider
    { provide: LOCALE_ID, useValue: 'es-AR' },

    // Title Strategy
    { provide: TitleStrategy, useClass: AppTitleStrategy },

    // Global error handler
    { provide: ErrorHandler, useClass: GlobalErrorHandler },

    // Custom Route Reuse Strategy for Tabs
    { provide: RouteReuseStrategy, useClass: CustomRouteReuseStrategy },

    // Initializer to resolve Tenant Context before anything else
    {
      provide: APP_INITIALIZER,
      useFactory: (tenantService: TenantService) => () => tenantService.init(),
      deps: [TenantService],
      multi: true,
    },

    // Clean up any stale service workers in dev mode (prevents cancelled preload warnings)
    {
      provide: APP_INITIALIZER,
      useFactory: () => () => {
        if (isDevMode() && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistrations().then(registrations => {
            for (const registration of registrations) {
              registration.unregister().catch(() => {});
            }
          }).catch(() => {});
        }
      },
      multi: true,
    },

    // Supabase Client Provider via SupabaseService
    {
      provide: SUPABASE_CLIENT,
      useFactory: (supabaseService: SupabaseService) =>
        supabaseService.getClient(),
      deps: [SupabaseService],
    },

    // Core Angular providers
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    ...(hasServerHydration ? [provideClientHydration(withEventReplay(), withNoIncrementalHydration())] : []),
    provideRouter(
      routes,
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
      ...(isTauri ? [withHashLocation()] : []),
    ),
    provideHttpClient(
      withFetch(),
      withInterceptors([
        // Order matters: interceptors form a chain where the first is outermost.
        // globalErrorInterceptor is outermost: it shows user notifications for errors
        //   that were NOT resolved by inner interceptors.
        // authInterceptor is innermost: it handles 401s by refreshing the token and
        //   retrying the request BEFORE the error reaches globalErrorInterceptor.
        // guestSessionInterceptor and timeoutInterceptor sit between them.
        globalErrorInterceptor,
        guestSessionInterceptor,
        timeoutInterceptor,
        authInterceptor,
      ]),
    ),
    provideServiceWorker('ngsw-worker.js?v=3', {
      enabled: !isDevMode() && !isTauri,
      registrationStrategy: 'registerImmediately',
    }),

    // Repositories
    { 
      provide: ProductRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskProductRepository) : inject(SupabaseProductRepository);
      }
    },
    {
      provide: StockRepository,
      useClass: SupabaseStockRepository,
    },
    { 
      provide: CategoryRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskCategoryRepository) : inject(SupabaseCategoryRepository);
      }
    },
    { 
      provide: BrandRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskBrandRepository) : inject(SupabaseBrandRepository);
      }
    },
    {
      provide: AppServiceRepository,
      useClass: SupabaseAppServiceRepository,
    },
    {
      provide: ServiceRepository,
      useClass: SupabaseServiceRepository,
    },
    {
      provide: ServiceBlockRepository,
      useClass: SupabaseServiceBlockRepository,
    },
    {
      provide: ServiceLeadRepository,
      useClass: SupabaseServiceLeadRepository,
    },
    { 
      provide: RepairRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskRepairRepository) : inject(SupabaseRepairRepository);
      }
    },
    { 
      provide: CustomerRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskCustomerRepository) : inject(SupabaseCustomerRepository);
      }
    },
    { provide: AnalyticsRepository, useClass: SupabaseAnalyticsRepository },
    { provide: UserProfileRepository, useClass: SupabaseUserProfileRepository },
    { provide: AccountRepository, useClass: SupabaseAccountRepository },
    { 
      provide: OrderRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskOrderRepository) : inject(SupabaseOrderRepository);
      }
    },
    {
      provide: CartRepository,
      useClass: SupabaseCartRepository,
    },
    { 
      provide: FinanceRepository, 
      useFactory: () => {
        return isTauri ? inject(FlaskFinanceRepository) : inject(SupabaseFinanceRepository);
      }
    },
    {
      provide: ProductReviewBaseRepository,
      useClass: SupabaseProductReviewRepository,
    },
    {
      provide: ProductStockRepository,
      useClass: SupabaseProductStockRepository,
    },
    {
      provide: PRODUCT_STOCK_REPOSITORY,
      useExisting: ProductStockRepository,
    },
    { provide: InvoiceRepository, useClass: SupabaseInvoiceRepository },
    { provide: CourseRepository, useClass: SupabaseCourseRepository },
    { provide: AcademyPaymentRepository, useClass: SupabaseAcademyPaymentRepository },
    {
      provide: NotificationBaseRepository,
      useClass: SupabaseNotificationRepository,
    },
    { provide: ICustomerDeviceRepository, useClass: SupabaseCustomerDeviceRepository },
    { provide: IEventBus, useClass: RxjsEventBusService },
    { provide: CashMovementRepository, useClass: SupabaseCashMovementRepository },
    { provide: SupplierRepository, useClass: SupabaseSupplierRepository },
  ],
};
