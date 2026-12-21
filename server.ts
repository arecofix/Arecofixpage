// --- INICIO PARCHE SUPABASE SSR ---
if (typeof globalThis.WebSocket === 'undefined') {
  (globalThis as any).WebSocket = class {
    CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
    readyState = 3;
    constructor(url: string, protocols?: string | string[]) {
      Promise.resolve().then(() => {
        if (typeof (this as any).onerror === 'function') (this as any).onerror(new Error('SSR'));
        if (typeof (this as any).onclose === 'function') (this as any).onclose({ code: 1000 });
      });
    }
    close() { }
    send() { }
    addEventListener(type: string, listener: any) {
      if (type === 'error' || type === 'close') {
        Promise.resolve().then(() => listener({ code: 1000 }));
      }
    }
    removeEventListener() { }
    dispatchEvent() { return true; }
  };
}
import 'dotenv/config';
import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine } from '@angular/ssr/node';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import bootstrap from './src/main.server';
import { securityMiddleware } from './server/middleware/security.middleware';
import { sitemapRoutes } from './server/routes/sitemap.routes';
import { feedRoutes } from './server/routes/feed.routes';
import { mercadopagoRoutes } from './server/routes/mercadopago.routes';
import { academySubscriptionRoutes } from './server/routes/academy-subscription.routes';
import { adminDashboardRoutes } from './server/routes/admin-dashboard.routes';
import { servicesRoutes } from './server/routes/services.routes';
import { chatbotRoutes } from './server/routes/chatbot.routes';
import { logsRoutes } from './server/routes/logs.routes';

// The Express app is exported so that it can be used by serverless Functions.
export function app(): express.Express {
  const server = express();
  server.disable('x-powered-by'); // Prevent backend stack leakage

  // CORS middleware allowing Authorization header on /api routes (placed before securityMiddleware)
  server.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = [
      'https://arecofix.com.ar',
      'https://www.arecofix.com.ar',
      'https://staging.arecofix.com.ar',
      'http://localhost:4200',
      'http://127.0.0.1:4200'
    ];
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, X-Requested-With, apikey');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Aplicar middlewares de seguridad y CSP
  server.use(securityMiddleware);

  // Client log sink must run BEFORE the global body parsers: it accepts raw
  // text/JSON/beacon blobs and must always answer 204 (a malformed body used to
  // surface as an HTML 400 from express.json()).
  server.use('/api/logs', logsRoutes);

  // Parse JSON and form bodies for API routes
  server.use(express.json({ limit: '2mb' }));
  server.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const serverDistFolder = dirname(fileURLToPath(import.meta.url));
  const browserDistFolder = resolve(serverDistFolder, '../browser');
  const indexHtml = join(serverDistFolder, 'index.server.html');

  const commonEngine = new CommonEngine({
    allowedHosts: [
      'arecofix.com.ar',
      'www.arecofix.com.ar',
      'staging.arecofix.com.ar',
      '137.131.131.98',
      'localhost',
      '127.0.0.1',
      'arecofix.web.app',
      'arecofix.firebaseapp.com'
    ]
  });

  server.set('view engine', 'html');
  server.set('views', browserDistFolder);

  // Rutas modulares (Sitemap, Feeds, Mercado Pago API, Servicios, etc.)
  server.use('/', sitemapRoutes);
  server.use('/feed', feedRoutes);
  server.use('/api/mercadopago', mercadopagoRoutes);
  server.use('/api/academy', academySubscriptionRoutes);
  server.use('/api/admin/dashboard', adminDashboardRoutes);
  server.use('/api/chatbot', chatbotRoutes);
  server.use('/', servicesRoutes);
  server.use('/api/webhooks/mercadopago-academy', (req, res, next) => {
    req.url = '/webhook';
    academySubscriptionRoutes(req, res, next);
  });

  // Any unknown /api/* path must answer JSON 404 instead of falling through to
  // the SSR renderer (which returned HTML and confused clients).
  server.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'Not found' });
  });

  // Interceptor 301 SSR para servicios con slug renombrado (preserva SEO)
  server.get('/servicios/:slug', async (req, res, next) => {
    try {
      const slug = String(req.params['slug'] || '');
      const supabaseUrl = (process.env['SUPABASE_URL'] || 'https://db.arecofix.com.ar').replace(/\/+$/, '');
      const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'] || process.env['SUPABASE_KEY'] || '';
      if (serviceKey && slug) {
        const redirRes = await fetch(
          `${supabaseUrl}/rest/v1/slug_redirects?entity_type=eq.service&old_slug=eq.${encodeURIComponent(slug)}&order=created_at.desc&limit=1`,
          { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
        );
        if (redirRes.ok) {
          const redirs = await redirRes.json();
          if (redirs && redirs.length > 0 && redirs[0].new_slug) {
            return res.redirect(301, `/servicios/${redirs[0].new_slug}`);
          }
        }
      }
    } catch {
      // Continue to next handler
    }
    next();
  });

  // 301 Permanent Redirects para rutas consolidadas (SEO preservation)
  server.get(['/prueba', '/free-trial'], (req, res) => {
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(301, `/prueba-gratis${query}`);
  });

  // 301 Permanent Redirects para /services y /services/:slug -> /servicios
  server.get('/services', (req, res) => {
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(301, `/servicios${query}`);
  });

  server.get('/services/:slug', (req, res) => {
    const slug = String(req.params['slug'] || '');
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(301, `/servicios/${encodeURIComponent(slug)}${query}`);
  });



  // Página de recuperación de emergencia para clientes trabados
  server.get('/recover', (req, res) => {
    res.setHeader('Clear-Site-Data', '"cache", "storage", "executionContexts"');
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Recuperando Arecofix...</title>
      </head>
      <body>
        <h1>Actualizando sistema... por favor espere.</h1>
        <script>
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistrations().then(function(registrations) {
              for(let registration of registrations) {
                registration.unregister();
              }
              setTimeout(() => {
                window.location.href = '/login';
              }, 1500);
            });
          } else {
            window.location.href = '/login';
          }
        </script>
      </body>
      </html>
    `);
  });

  // Asegurar que los archivos del service worker nunca se cacheen ni por el navegador ni por Cloudflare
  server.get(['/ngsw.json', '/ngsw-worker.js'], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    next();
  });

  // Serve static files from /browser AFTER dynamic routes
  server.use(express.static(browserDistFolder, {
    maxAge: '1y',
    index: false
  }));

  // All regular routes use the Angular Engine
  server.get(/(.*)/, (req, res, next) => {
    const { originalUrl, baseUrl, headers } = req;

    // Check X-Forwarded-Proto for correct protocol behind proxies like Firebase / Cloud Functions
    const protocol = headers['x-forwarded-proto'] || req.protocol;
    const host = headers['x-forwarded-host'] || headers.host;

    const fullUrl = `${protocol}://${host}${originalUrl}`;

    const userAgent = headers['user-agent']?.toLowerCase() || '';
    const isBot = /googlebot|facebookexternalhit|whatsapp|twitterbot|linkedinbot|bingbot|pinterest/i.test(userAgent);

    const pathname = (originalUrl.split('?')[0] || '/').replace(/\/+$/, '') || '/';

    /**
     * Never let a CDN/browser keep a stale shell for authenticated screens:
     * the HTML references hashed bundles, so caching it produced old chunks
     * being served to logged-in users (that is how a removed widget kept
     * appearing on mobile for days).
     */
    const isPrivateRoute =
      pathname === '/admin' || pathname.startsWith('/admin/') ||
      /^\/[^/]+\/admin(\/|$)/.test(pathname) ||          // /:slug/admin
      /^\/academy\/[^/]+\/aula(\/|$)/.test(pathname) ||   // aula virtual
      ['/login', '/register', '/perfil', '/checkout', '/upgrade-required'].some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
      );

    const isAcademyDynamicRoute = pathname === '/academy' || pathname.startsWith('/academy/');

    if (isPrivateRoute) {
      res.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    } else if (isAcademyDynamicRoute) {
      // El catálogo y la ficha de cursos se editan en caliente desde el admin:
      // el HTML SSR no debe quedar cacheado en CDN/browser con datos viejos.
      res.set('Cache-Control', 'public, max-age=0, s-maxage=0, must-revalidate');
    } else if (isBot) {
      // Bots: keep link previews fresh but allow a short CDN cache.
      res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
    } else {
      // Public HTML: browsers always revalidate (cheap 304 via ETag) so a new
      // deploy is picked up immediately, while the CDN can still absorb bursts.
      res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=30');
    }
    res.set('Vary', 'User-Agent');

    commonEngine
      .render({
        bootstrap,
        documentFilePath: indexHtml,
        url: fullUrl,
        publicPath: browserDistFolder,
        providers: [
          { provide: APP_BASE_HREF, useValue: baseUrl },
        ],
      })
      .then((html) => {
        // Detect 404: if the requested path doesn't match any known valid prefix,
        // return a real HTTP 404 so bots and crawlers see the correct status.
        const validPrefixes = [
          '/', '/celular', '/servicios', '/productos', '/repuestos',
          '/categorias', '/nosotros', '/contacto', '/academy', '/blog',
          '/posts', '/portfolio', '/gsm', '/privacy', '/terms', '/sitemap',
          '/fixtecnicos', '/recursos', '/tracking', '/checkout', '/perfil',
          '/login', '/register', '/admin', '/upgrade-required', '/diagnostico',
          '/electricista',
        ];
        const isBranchRoute = /^\/[a-zA-Z0-9_-]+(\/admin(\/.*)?)?$/.test(pathname);
        const isKnownRoute = isBranchRoute || validPrefixes.some(
          (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
        );
        if (!isKnownRoute) {
          res.status(404);
        }
        res.send(html);
      })
      .catch((err) => {
        console.error('[SSR Render Error] Falling back to client-side rendering for URL:', fullUrl, err?.message || err);
        res.sendFile(join(browserDistFolder, 'index.html'));
      });
  });

  return server;
}

function run(): void {
  const port = process.env['PORT'] || 4000; // Default port for SSR server
  const server = app();
  server.listen(port, () => {
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

const mainModule = process.argv[1];
const modulePath = fileURLToPath(import.meta.url);

if (mainModule && (mainModule === modulePath || mainModule + '.mjs' === modulePath)) {
  run();
}
