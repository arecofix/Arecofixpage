import { Injectable, inject, PendingTasks, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '@env/environment';
import { LoggerService } from './logger.service';
import { OfflineSyncService } from './offline-sync.service';
import { getOrCreateGuestSessionId } from '../utils/uuid.utils';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  private logger = inject(LoggerService);
  private syncService = inject(OfflineSyncService);
  private platformId = inject(PLATFORM_ID);
  private client: SupabaseClient;

  private cacheMap = new Map<string, { data: string; headers: [string, string][]; status: number; statusText: string; expiresAt: number }>();
  private cacheEpoch = 0;

  /** Guards the "invalid session" recovery so it runs once, never in a loop. */
  private sessionCleanupPromise: Promise<void> | null = null;
  private lastSessionCleanupAt = 0;
  private static readonly SESSION_CLEANUP_THROTTLE_MS = 30_000;

  private pendingTasks = inject(PendingTasks);

  /**
   * Removes every persisted Supabase auth key (localStorage + sessionStorage).
   * The remember-me flag decides which store is used, so both are cleaned.
   */
  private clearPersistedAuthTokens(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem('supabase-auth-token');
      sessionStorage.removeItem('supabase-auth-token');
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('sb-') && key.endsWith('-auth-token')) localStorage.removeItem(key);
      });
      Object.keys(sessionStorage).forEach(key => {
        if (key.startsWith('sb-') && key.endsWith('-auth-token')) sessionStorage.removeItem(key);
      });
    } catch {
      // Storage can be blocked (private mode / iOS quota); never throw.
    }
  }

  /**
   * Invalid refresh tokens (HTTP 400 on /auth/v1/token?grant_type=refresh_token)
   * are terminal: retrying just floods the network and the console with errors.
   * This runs the recovery ONCE (single-flight + 30s throttle) so mobile clients
   * do not spin in a signOut loop while the user keeps browsing.
   */
  private recoverInvalidSession(reason: string): void {
    if (typeof window === 'undefined') return;
    if (this.sessionCleanupPromise) return; // already recovering
    const now = Date.now();
    if (now - this.lastSessionCleanupAt < SupabaseService.SESSION_CLEANUP_THROTTLE_MS) return;
    this.lastSessionCleanupAt = now;

    this.sessionCleanupPromise = (async () => {
      try {
        this.logger.warn(`[Auth] Invalid session detected (${reason}). Clearing local session once.`);
        this.clearPersistedAuthTokens();
        // scope: 'local' prevents another network round-trip to /auth/v1/logout
        await this.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      } catch {
        // Recovery must never break navigation.
      } finally {
        this.sessionCleanupPromise = null;
      }
    })();
  }

  private cache(key: string, value: { data: string; headers: [string, string][]; status: number; statusText: string; expiresAt: number }): void {
    // En SSR NO cachear en memoria (causa memory leak en el heap de Node.js)
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    // Cap LRU de 20 entradas para evitar crecimiento desmedido en memoria cliente
    if (this.cacheMap.size >= 20) {
      const oldestKey = this.cacheMap.keys().next().value;
      if (oldestKey) {
        this.cacheMap.delete(oldestKey);
      }
    }
    this.cacheMap.set(key, value);
  }

  constructor() {
    const dataBaseUrl = environment.supabaseDataUrl || environment.supabaseUrl;
    const authBaseUrl = environment.supabaseUrl;

    // Expose cache clearing hook for Cypress E2E tests
    if (typeof window !== 'undefined') {
      (window as any).__clearSupabaseCache = () => {
        this.clearCache();
      };
    }

    // Custom fetch with cache and retry logic to reduce egress and handle network drops
    const customFetch = async (url: RequestInfo | URL, options?: RequestInit): Promise<Response> => {
      const removeTask = this.pendingTasks.add();
      try {
        const urlStr = typeof url === 'string' ? url : (url as URL).toString();
        const parsedUrl = new URL(urlStr);
        const targetUrl = parsedUrl.pathname.includes('/rest/v1/')
          ? new URL(urlStr.replace(new URL(urlStr).origin, new URL(dataBaseUrl).origin))
          : new URL(urlStr);

        // Remove x-client-info header to avoid CORS issues with custom PostgREST
        const headers = new Headers(options?.headers);
        headers.delete('x-client-info');
        headers.delete('X-Client-Info');

        // Automatically inject x-guest-session header exclusively for guest carts and orders RLS
        const needsGuestSession = urlStr.includes('/rest/v1/orders') || urlStr.includes('/rest/v1/order_items');
        if (typeof window !== 'undefined' && needsGuestSession && !headers.has('x-guest-session')) {
          const guestSession = getOrCreateGuestSessionId();
          if (guestSession) {
            headers.set('x-guest-session', guestSession);
          }
        }
        options = { ...(options || {}), headers };

        const method = (options?.method || 'GET').toUpperCase();
        const requestUrl = targetUrl.toString();
        const isRpc = targetUrl.pathname.includes('/rpc/');
        const isReadRpc = isRpc && (targetUrl.pathname.includes('/get_') || targetUrl.pathname.includes('/check_'));
        const isVolatileUserEndpoint =
          requestUrl.includes('/course_enrollments') ||
          requestUrl.includes('/course_progress') ||
          requestUrl.includes('/course_exam_submissions') ||
          requestUrl.includes('/course_certificates') ||
          requestUrl.includes('/academy_subscriptions') ||
          requestUrl.includes('/academy_payments') ||
          requestUrl.includes('/check_and_update_membership_status');
        const isCacheable =
          !isVolatileUserEndpoint &&
          ((method === 'GET' && requestUrl.includes('/rest/v1/')) ||
            (method === 'POST' && isReadRpc));
        const isMutation = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
          (requestUrl.includes('/rest/v1/') || isRpc) &&
          !isReadRpc;
        
        // Fast in-memory cache check (only in browser, SSR must never cache in heap)
        const CACHE_TTL = 60000;
        const bodyPayload = typeof options?.body === 'string' ? options.body : '';
        const cacheKey = (method === 'POST' && isReadRpc) ? `${requestUrl}#${bodyPayload}` : requestUrl;
        const requestEpoch = this.cacheEpoch;

        if (isPlatformBrowser(this.platformId) && isCacheable) {
          const cached = this.cacheMap.get(cacheKey);
          if (cached && cached.expiresAt > Date.now()) {
            this.logger.info(`[SupabaseCache] Serving from memory cache: ${requestUrl}`);
            return new Response(cached.data, {
              status: cached.status,
              statusText: cached.statusText,
              headers: new Headers(cached.headers)
            });
          }
        }
      // SSR/Node exposes navigator without an onLine property; only an explicit
      // false means the browser is actually offline.
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (isOffline) {
         if (isCacheable) {
           try {
             const cachedDB = await this.syncService.getCachedRequest(cacheKey);
             if (cachedDB) {
               this.logger.info(`[OfflineSync] Serving from IndexedDB cache: ${requestUrl}`);
               return new Response(cachedDB.data, {
                 status: cachedDB.status,
                 statusText: cachedDB.statusText,
                 headers: new Headers(cachedDB.headers)
               });
             }
           } catch (e) {}
           throw new Error('No internet connection and no offline cache available');
        } else if (isMutation) {
           this.logger.info(`[OfflineSync] Offline detected. Queueing mutation: ${method} ${urlStr}`);
           const headersArray: [string, string][] = [];
           if (options?.headers) {
             new Headers(options.headers).forEach((val, key) => headersArray.push([key, val]));
           }
           
           await this.syncService.enqueueMutation(urlStr, method, headersArray, typeof options?.body === 'string' ? options.body : null);
           
           // Mock successful response based on payload to keep UI functioning
           let mockResponseData: unknown[] = [];
           if (options?.body && typeof options.body === 'string') {
              try {
                const parsed = JSON.parse(options.body);
                mockResponseData = Array.isArray(parsed) ? parsed : [parsed];
              } catch (e) {}
           }
           
           return new Response(JSON.stringify(mockResponseData), {
             status: method === 'POST' ? 201 : 200,
             statusText: 'OK (Offline Mock)',
             headers: new Headers([['Content-Type', 'application/json']])
           });
        } else {
           throw new Error('No internet connection');
        }
      }

      const MAX_RETRIES = 3;
      const RETRY_DELAY = 1500;
      let lastError: unknown;

       for (let i = 0; i < MAX_RETRIES; i++) {
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        try {
          const controller = new AbortController();
          const fetchOptions = { ...options, signal: controller.signal };
          // Prefer window.fetch in the browser so Cypress can intercept it,
          // but fall back to globalThis.fetch during SSR (Node has no window).
          const fetchImpl = typeof window !== 'undefined' && typeof window.fetch === 'function'
            ? window.fetch.bind(window)
            : (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
              ? globalThis.fetch.bind(globalThis)
              : null);
          if (!fetchImpl) {
            throw new Error('Fetch API unavailable in this environment');
          }
          const fetchPromise = fetchImpl(requestUrl, fetchOptions);
          const timeoutPromise = new Promise<Response>((_, reject) => {
              timeoutId = setTimeout(() => {
                  controller.abort();
                  reject(new Error(`Fetch timeout (${url})`));
              }, 15000);
          });
          
          const response = await Promise.race([fetchPromise, timeoutPromise]);
          clearTimeout(timeoutId);

          if (!response.ok && response.status >= 500) {
              const errorText = await response.text().catch(() => 'No error body');
              console.error(`[Supabase] 500 on ${requestUrl} - Details:`, errorText);
              throw new Error(`Server Error: ${response.status} - ${errorText}`);
          }
          
          if (!response.ok && (response.status === 402 || response.status === 429)) {
              const errorText = await response.text().catch(() => 'No error body');
              console.error(`[Supabase] ${response.status} on ${requestUrl} - Details:`, errorText);
              lastError = new Error(`Quota Exceeded: ${response.status} - ${errorText}`);
              break; // Skip retries, go straight to failover
          }

          // Intercept 400 refresh token expiration without throwing disruptive errors.
          // Only the refresh grant qualifies: a failed password login also answers
          // 400 from /auth/v1/token, and treating it as a dead session would wipe
          // the credentials of an already logged-in user who mistyped a password.
          const isTokenEndpoint = requestUrl.includes('/auth/v1/token');
          const isRefreshGrant = requestUrl.includes('grant_type=refresh_token')
            || (isTokenEndpoint && requestUrl.includes('refresh_token'));

          if (!response.ok && response.status === 400 && isRefreshGrant) {
             // Single throttled recovery: clear the persisted session and sign out
             // locally once. Never alert()/reload() here (that looped on mobile).
             this.recoverInvalidSession('refresh_token 400');
          }

          // Intercept 401 JWT errors directly from PostgREST
          if (!response.ok && response.status === 401) {
             try {
                const clonedResponse = response.clone();
                const errorText = await clonedResponse.text();
                if (errorText.includes('JWSError') || errorText.includes('PGRST301') || errorText.includes('Invalid number of parts')) {
                   if (typeof window !== 'undefined') {
                      if (localStorage.getItem('cypress-test') === 'true') {
                         console.warn('[SupabaseCache] Detected 401 JWT error in Cypress test, ignoring to prevent reload loop');
                         return response;
                      }
                      // No alert() + reload(): that combination trapped mobile users
                      // in a reload loop. Recover the session silently instead.
                      this.recoverInvalidSession('401 JWT error');
                   }
                }
             } catch (e) {
                // Ignore clone errors
             }
          }

          if (isCacheable && response.ok && requestEpoch === this.cacheEpoch) {
            const clonedResponse = response.clone();
            const textData = await clonedResponse.text();
            const headersArray: [string, string][] = [];
            clonedResponse.headers.forEach((val, key) => {
              headersArray.push([key, val]);
            });

            this.cache(cacheKey, {
              data: textData,
              headers: headersArray,
              status: clonedResponse.status,
              statusText: clonedResponse.statusText,
              expiresAt: Date.now() + CACHE_TTL
            });
            
            // Persist to IndexedDB for offline support (browser only)
            if (isPlatformBrowser(this.platformId)) {
              await this.syncService.cacheGetRequest(cacheKey, textData, clonedResponse.status, clonedResponse.statusText, headersArray);
            }
          }

          if (isMutation && response.ok) {
            this.logger.info(`[SupabaseCache] Mutation detected: ${method} ${requestUrl}. Clearing cache.`);
            this.cacheEpoch++;
            this.cacheMap.clear();
            await this.syncService.clearCache();
          }

          return response;
        } catch (error: unknown) {
          clearTimeout(timeoutId);
          lastError = error;
          console.warn(`[SupabaseService] ${method} ${url} fetch failed (attempt ${i + 1}/${MAX_RETRIES}):`, (error as Error).message);
          if (i < MAX_RETRIES - 1) {
            await new Promise(resolve => setTimeout(resolve, RETRY_DELAY * (i + 1)));
          }
        }
      }
      
      // Error Boundary fallback
      // Try to read from IndexedDB as absolute fallback
      if (isCacheable) {
         try {
           const cachedDB = await this.syncService.getCachedRequest(cacheKey);
           if (cachedDB) {
             this.logger.warn(`[OfflineSync] Fallback to IndexedDB after fetch failure: ${requestUrl}`);
             return new Response(cachedDB.data, {
               status: cachedDB.status,
               statusText: cachedDB.statusText,
               headers: new Headers(cachedDB.headers)
             });
           }
         } catch (e) {}
         
         // D1 Failover si no hay cache en IndexedDB (solo catálogo público, nunca transaccional)
         const isTransactional = requestUrl.includes('/orders') || requestUrl.includes('/order_items') || requestUrl.includes('/service_leads');
         if (!isTransactional) {
           this.logger.warn(`[Failover] No IndexedDB cache found. Attempting D1 Failover for: ${requestUrl}`);
           try {
               const d1WorkerUrl = 'https://arecofix-d1-failover.ezequielenrico15.workers.dev';
               const urlObj = new URL(requestUrl);
               const pathAndQuery = urlObj.pathname.replace('/rest/v1/', '') + urlObj.search;
               
               const d1Origin = typeof window !== 'undefined'
                   ? window.location.origin
                   : new URL(environment.baseUrl).origin;
               const d1Response = await fetch(`${d1WorkerUrl}/${pathAndQuery}`, {
                   method: 'GET',
                   headers: {
                       'Accept': 'application/json',
                       'Origin': d1Origin
                   }
               });
               
               if (d1Response.ok) {
                   const textData = await d1Response.text();
                   this.logger.info(`[Failover] Successfully fetched from D1: ${requestUrl}`);
                   return new Response(textData, {
                       status: 200,
                       statusText: 'OK',
                       headers: new Headers([['Content-Type', 'application/json']])
                   });
               } else {
                   this.logger.warn(`[Failover] D1 responded with ${d1Response.status}`);
               }
           } catch (d1Error) {
               this.logger.warn(`[Failover] D1 Worker fetch failed for ${requestUrl}`, d1Error);
           }
         }
      } else if (isMutation) {
         // Si es mutación y falló por timeout o error de red, encolar en IndexedDB
         this.logger.warn(`[OfflineSync] Fallback to Queue after network failure: ${method} ${requestUrl}`);
         const headersArray: [string, string][] = [];
         if (options?.headers) {
           new Headers(options.headers).forEach((val, key) => headersArray.push([key, val]));
         }
         
         await this.syncService.enqueueMutation(urlStr, method, headersArray, typeof options?.body === 'string' ? options.body : null);
         
         let mockResponseData: Record<string, unknown>[] = [];
         if (options?.body && typeof options.body === 'string') {
            try {
              const parsed = JSON.parse(options.body);
              mockResponseData = Array.isArray(parsed) ? parsed : [parsed];
            } catch (e) {}
         }
         
         return new Response(JSON.stringify(mockResponseData), {
           status: method === 'POST' ? 201 : 200,
           statusText: 'OK (Offline Mock Fallback)',
           headers: new Headers([['Content-Type', 'application/json']])
         });
      }
      
      this.logger.error('Supabase fetch critically failed after retries', lastError, { source: 'supabase_fetch' });
      
      // Dispatch custom event so the UI can show a friendly offline/error banner
      if (typeof window !== 'undefined') {
         (window as any).__supabaseDownDispatched = true;
         window.dispatchEvent(new CustomEvent('supabase-down', { detail: lastError }));
      }
      
      throw lastError;
      } finally {
        removeTask();
      }
    };

    const isBrowser = typeof window !== 'undefined';
    class DummyWebSocket {
      CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
      readyState = 3;
      constructor() {
        Promise.resolve().then(() => {
          if (typeof (this as any).onerror === 'function') (this as any).onerror(new Error('SSR'));
          if (typeof (this as any).onclose === 'function') (this as any).onclose({ code: 1000 });
        });
      }
      close() {}
      send() {}
      addEventListener(type: string, listener: unknown) {
        if (type === 'error' || type === 'close') {
          Promise.resolve().then(() => {
            if (typeof listener === 'function') {
              (listener as (ev: unknown) => void)({ code: 1000 });
            } else if (listener && typeof (listener as { handleEvent?: unknown }).handleEvent === 'function') {
              (listener as { handleEvent: (ev: unknown) => void }).handleEvent({ code: 1000 });
            }
          });
        }
      }
      removeEventListener() {}
      dispatchEvent() { return true; }
    }

    this.client = createClient(
      authBaseUrl,
      environment.supabaseKey,
      {
        global: {
          fetch: customFetch
        },
        db: {
          schema: 'public'
        },
        realtime: {
          params: {
            eventsPerSecond: 2,
          },
          transport: (isBrowser && environment.enableRealtime === true) ? undefined : (DummyWebSocket as any)
        },
        auth: {
          storage: {
            getItem: (key) => {
              if (typeof window === 'undefined') return null;
              const rememberMe = localStorage.getItem('supabase-remember-me') === 'true';
              const raw = rememberMe ? localStorage.getItem(key) : (sessionStorage.getItem(key) || localStorage.getItem(key));
              if (!raw) return null;
              try {
                const parsed = JSON.parse(raw);
                if (key.includes('auth-token') && parsed && typeof parsed === 'object') {
                  if (!parsed.access_token && !parsed.refresh_token) {
                    localStorage.removeItem(key);
                    sessionStorage.removeItem(key);
                    return null;
                  }
                }
              } catch {
                localStorage.removeItem(key);
                sessionStorage.removeItem(key);
                return null;
              }
              return raw;
            },
            setItem: (key, value) => {
              if (typeof window === 'undefined') return;
              const rememberMe = localStorage.getItem('supabase-remember-me') === 'true';
              if (rememberMe) {
                 localStorage.setItem(key, value);
                 sessionStorage.removeItem(key);
              } else {
                 sessionStorage.setItem(key, value);
                 localStorage.removeItem(key);
              }
            },
            removeItem: (key) => {
              if (typeof window === 'undefined') return;
              localStorage.removeItem(key);
              sessionStorage.removeItem(key);
            }
          },
          persistSession: typeof window !== 'undefined',
          autoRefreshToken: typeof window !== 'undefined',
          detectSessionInUrl: typeof window !== 'undefined'
        }
      },
    );

    // Handle auth state changes and clean up invalid refresh tokens
    if (typeof window !== 'undefined') {
      this.client.auth.onAuthStateChange((event, session) => {
        // Silenced Auth Event logs to reduce console noise during background syncs
        
        // If initial session fails or refresh token is invalid, clean up storage
        if (event === 'INITIAL_SESSION') {
          // Check if we have a session but it might be invalid
          if (session) {
            // Session exists, let it proceed
            return;
          }
        }
        
        // If token refresh fails, sign out cleanly to allow public navigation
        if (event === 'TOKEN_REFRESHED') {
          if (!session) {
            this.recoverInvalidSession('TOKEN_REFRESHED without session');
          }
        }
        
        // Handle SIGNED_OUT event to ensure clean state
        if (event === 'SIGNED_OUT') {
          this.logger.info('User signed out, storage cleaned');
        }
      });

      // Listen for unhandled promise rejections related to auth errors
      window.addEventListener('unhandledrejection', (event) => {
        const errorMessage = String(event.reason);
        
        // Handle invalid refresh tokens and 4-part JWT errors from old sessions
        if (
            errorMessage.includes('Invalid Refresh Token') || 
            errorMessage.includes('Refresh Token Not Found') ||
            (errorMessage.includes('400') && errorMessage.includes('refresh_token')) ||
            errorMessage.includes('JWSError') ||
            errorMessage.includes('Invalid number of parts') ||
            errorMessage.includes('PGRST301')
        ) {
          this.logger.warn('Detected invalid token or session in unhandled rejection, cleaning storage');
          event.preventDefault();
          this.recoverInvalidSession('unhandled rejection');
        }
      });
    }
  }

  getClient(): SupabaseClient {
    return this.client;
  }

  async clearCache(): Promise<void> {
    this.logger.info('[SupabaseCache] Manually clearing cache.');
    this.cacheEpoch++;
    this.cacheMap.clear();
    await this.syncService.clearCache();
  }

  /**
   * Invalida todas las entradas de caché de una tabla específica.
   * Útil tras mutaciones directas al cliente Supabase (sin pasar por customFetch).
   */
  clearCacheForTable(tableName: string): void {
    let cleared = 0;
    this.cacheEpoch++;
    for (const key of this.cacheMap.keys()) {
      if (key.includes(`/rest/v1/${tableName}`)) {
        this.cacheMap.delete(key);
        cleared++;
      }
    }
    this.logger.info(`[SupabaseCache] Cleared ${cleared} cache entries for table: ${tableName}`);
  }

  async testConnection(): Promise<boolean> {
    try {
      const { error } = await this.client
        .from('profiles')
        .select('id')
        .limit(1);
      return !error;
    } catch (err) {
      this.logger.error('Supabase connection test failed', err);
      return false;
    }
  }
}
