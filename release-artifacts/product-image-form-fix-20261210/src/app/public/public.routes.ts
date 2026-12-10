import { Routes, ActivatedRouteSnapshot } from '@angular/router';
import { TenantIsolationGuard } from '@app/shared/guards/tenant-isolation.guard';
import { branchSlugMatcher } from '@app/guards/system-reserved.guard';
import { BranchResolver } from '@app/core/resolvers/branch.resolver';
import { tauriRootRedirectGuard } from '@app/guards/tauri-root-redirect.guard';
import { trackingSeoResolver } from '@app/core/resolvers/tracking-seo.resolver';
import { noAuthGuard, authGuard } from '@app/guards/auth.guard';

export function serviceTitleResolver(route: ActivatedRouteSnapshot): string {
  const slug = (route.paramMap.get('slug') || '').toLowerCase().trim();
  if (slug === 'auditoria-de-sitios-web') {
    return 'Auditoría de Sitios Web en Marcos Paz | Arecofix';
  }
  if (slug === 'arecofix') {
    return 'Servicios de Tecnología en Marcos Paz | Arecofix';
  }
  if (slug.includes('recuperar') || slug.includes('datos')) {
    return 'Recuperación de Datos en Marcos Paz | Arecofix';
  }
  const clean = slug.replace(/-/g, ' ');
  const title = clean.split(' ').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `${title || 'Servicio Especializado'} en Marcos Paz | Arecofix`;
}

export const publicRoutes: Routes = [
  {
    matcher: branchSlugMatcher,
    loadComponent: () => import('@app/public/branch-store/layout/branch-layout.component').then(m => m.BranchLayoutComponent),
    resolve: { branchData: BranchResolver },
    children: [
      {
        path: '',
        loadComponent: () => import('@app/public/branch-store/branch-home/branch-home.component').then(m => m.BranchHomeComponent)
      }
    ]
  },
  {
    path: 'reserva',
    loadComponent: () => import('@app/public/standalone-reservation/standalone-reservation.component').then(m => m.StandaloneReservationComponent),
    canActivate: [TenantIsolationGuard]
  },
  {
    title: 'Arecofix',
    path: '',
    loadComponent: () => import('@app/public/layout/public-layout').then(m => m.PublicLayout),
    canActivate: [TenantIsolationGuard],
    children: [
      {
        title: 'Consultoría IT & Software Solutions | Arecofix ',
        path: '',
        canActivate: [tauriRootRedirectGuard],
        loadComponent: () => import('./home/public-home-page').then(m => m.PublicHomePage),
        data: {
          seo: {
            title: 'Consultoría IT & Software Solutions | Arecofix',
            description: 'Creamos software a medida, plataformas SaaS y arquitectura tecnológica para automatizar procesos, reducir costos operativos y escalar empresas.',
            imageUrl: 'assets/img/branding/inicio.webp',
            keywords: 'desarrollo de software en buenos aires, sistemas de gestion, saas, desarrollo de aplicaciones, desarrollo web argentina, arecofix, tecnologia argentina'
          }
        }
      },
      {
        path: 'prueba',
        redirectTo: 'prueba-gratis',
      },
      {
        path: 'free-trial',
        redirectTo: 'prueba-gratis',
      },
      {
        title: 'Servicio técnico de Celulares en Marcos Paz | Reparación de Módulos y Baterías',
        path: 'celular',
        loadComponent: () => import('@app/public/landing/celular/celular-landing.component').then(m => m.CelularLandingComponent),
        data: {
          seo: {
            title: 'Servicio técnico de Celulares en Marcos Paz | Reparación de Módulos y Baterías',
            description: 'Reparación de celulares en Marcos Paz en el día. Cambio de módulos, baterías, pines de carga y microsoldadura en celulares iPhone, Samsung y más con garantía escrita.',
            imageUrl: 'assets/img/branding/og-celular.webp',
            keywords: 'servicio técnico de celulares en marcos paz, reparación de celulares en marcos paz, arreglo de celulares en marcos paz, taller de celulares marcos paz, cambio de pantalla marcos paz',
            schema: {
              '@context': 'https://schema.org',
              '@type': 'MobilePhoneRepair',
              '@id': 'https://arecofix.com.ar/celular',
              'name': 'Arecofix Servicio Técnico',
              'image': 'https://arecofix.com.ar/assets/img/branding/logo/logo-normal1.PNG',
              'description': 'Servicio técnico especializado en reparación de celulares en Marcos Paz. Arreglos con garantia.',
              'priceRange': '$$',
              'address': {
                '@type': 'PostalAddress',
                'streetAddress': 'Jorge Newbery 69',
                'addressLocality': 'Marcos Paz',
                'addressRegion': 'Buenos Aires',
                'postalCode': '1727',
                'addressCountry': 'AR'
              },
              'geo': {
                '@type': 'GeoCoordinates',
                'latitude': -34.767191,
                'longitude': -58.817973
              },
              'url': 'https://arecofix.com.ar/celular',
              'telephone': '+5491125960900',
              'openingHoursSpecification': [
                {
                  '@type': 'OpeningHoursSpecification',
                  'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
                  'opens': '09:00',
                  'closes': '19:00'
                },
                {
                  '@type': 'OpeningHoursSpecification',
                  'dayOfWeek': 'Saturday',
                  'opens': '09:00',
                  'closes': '13:00'
                }
              ],
              'aggregateRating': {
                '@type': 'AggregateRating',
                'ratingValue': '4.8',
                'reviewCount': '120'
              }
            }
          }
        }
      },
      {
        title: 'Categories',
        path: 'categories',
        loadChildren: () => import('@app/public/categories/categories.routes'),
      },
      {
        title: 'Productos',
        path: 'productos',
        loadChildren: () => import('@app/public/products/products.routes'),
      },
      {
        title: 'Mayorista y Venta de Repuestos para Celulares | Envíos a Todo el País',
        path: 'repuestos',
        loadComponent: () => import('@app/public/repuestos/repuestos').then((m) => m.RepuestosComponent),
        data: {
          seo: {
            title: 'Mayorista y Venta de Repuestos para Celulares | Envíos a Todo el País',
            description: 'Catálogo de repuestos e insumos para celulares: módulos, baterías, pines de carga y herramientas. Venta a técnicos y público en Marcos Paz con envíos a toda Argentina.',
            imageUrl: 'assets/img/branding/og-repuestos.png'
          }
        }
      },
      {
        title: 'Prueba Gratis | Arecofix',
        path: 'prueba-gratis',
        loadComponent: () => import('@app/public/prueba-gratis/prueba-gratis.component').then((m) => m.PruebaGratisComponent),
        data: {
          seo: {
            title: 'Prueba Gratis del Sistema | Arecofix',
            description: 'Comenzá a usar Arecofix totalmente gratis. Gestioná tus reparaciones, clientes e inventario de forma fácil.',
            imageUrl: 'assets/img/branding/inicio.jpg'
          }
        }
      },
      {
        title: 'Iniciar Sesion',
        path: 'login',
        canActivate: [noAuthGuard],
        loadComponent: () =>
          import('@app/public/auth/login/login.component').then(
            (m) => m.LoginComponent
          ),
      },
      {
        title: 'Registrarse',
        path: 'register',
        canActivate: [noAuthGuard],
        loadComponent: () =>
          import('@app/public/auth/register/register.component').then(
            (m) => m.RegisterComponent
          ),
      },
      {
        title: 'Recuperar Contraseña',
        path: 'forgot-password',
        canActivate: [noAuthGuard],
        loadComponent: () =>
          import('@app/public/auth/forgot-password/forgot-password.component').then(
            (m) => m.ForgotPasswordComponent
          ),
      },
      {
        title: 'Perfil',
        path: 'perfil',
        loadComponent: () =>
          import('@app/public/profile/profile.component').then(
            (m) => m.ProfileComponent
          ),
      },
      {
        title: 'GSM',
        path: 'gsm',
        loadChildren: () => import('@app/public/gsm/gsm.routes').then(m => m.gsmRoutes),
      },
      {
        title: 'Portfolio - Ezequiel Enrico Areco | Java Backend Engineer',
        path: 'portfolio',
        loadComponent: () =>
          import('./portfolio/portfolio').then(
            (m) => m.PortfolioComponent
          ),
        data: {
          seo: {
            title: 'Ezequiel Enrico Areco - Java Backend Engineer | Portfolio',
            description: 'Desarrollador Backend enfocado en APIs robustas con Java, Spring Boot y Project Loom. Con experiencia en persistencia JPA/Hibernate, bases de datos SQL, Docker y Git.',
            imageUrl: 'assets/img/portfolio/ezequiel-enrico-areco.jpeg',
            keywords: 'java developer, spring boot, project loom, hibernate, jpa, backend engineer, databases, docker, git, ezequiel enrico areco',
            type: 'profile',
            schema: {
              '@context': 'https://schema.org',
              '@type': 'Person',
              'name': 'Ezequiel Enrico Areco',
              'jobTitle': 'Java Backend Engineer',
              'url': 'https://arecofix.com.ar/portfolio',
              'image': 'https://arecofix.com.ar/assets/img/portfolio/ezequiel-enrico-areco.jpeg',
              'sameAs': [
                'https://www.linkedin.com/in/ezequiel-enrico/',
                'https://github.com/arecofix'
              ],
              'knowsAbout': ['Java', 'Spring Boot', 'Project Loom', 'Hibernate', 'JPA', 'SQL Databases', 'Docker', 'Git'],
              'worksFor': {
                '@type': 'Organization',
                'name': 'Arecofix'
              }
            }
          }
        }
      },
      {
        title: 'Nosotros',
        path: 'nosotros',
        loadComponent: () =>
          import('@app/public/nosotros/nosotros').then(
            (m) => m.NosotrosComponent
          ),
        data: {
          seo: {
            title: 'Sobre Nosotros | Arecofix - Innovación y Compromiso',
            description: 'Conocé al equipo detrás de Arecofix. Somos expertos en tecnología comprometidos con brindar soluciones de calidad en Marcos Paz.',
            imageUrl: 'assets/img/cursos/profesor.png',
            type: 'article'
          }
        }
      },
      {
        title: 'Contacto',
        path: 'contacto',
        loadComponent: () =>
          import('@app/public/contacto/contacto').then(
            (m) => m.ContactoComponent
          ),
        data: {
          seo: {
            title: 'Contacto | Arecofix - Estamos para Ayudarte',
            description: '¿Tenés alguna consulta o necesitás soporte técnico? Contáctanos por WhatsApp, Email o visitanos en nuestro local.',
            imageUrl: 'assets/img/branding/inicio.jpg'
          }
        }
      },
      {
        title: 'Servicios',
        path: 'servicios',
        loadComponent: () =>
          import('@app/public/services/public-services-list.component').then(
            (m) => m.PublicServicesListComponent
          ),
        data: {
          seo: {
            title: 'Servicios de Tecnología y Reparación | Arecofix',
            description: 'Soluciones integrales: Reparación de Celulares, Desarrollo de Software, Instalacion de Cámaras de Seguridad y Soporte IT para empresas.',
            imageUrl: 'assets/img/branding/inicio.jpg',
            keywords: 'servicios informaticos, reparacion celulares, desarrollo software, soporte it, Electricidad Industrial'
          }
        }
      },
      {
        path: 'services',
        redirectTo: 'servicios',
      },
      {
        path: 'services/:slug',
        redirectTo: 'servicios/:slug',
      },
      {
        path: 'servicios/:slug',
        title: serviceTitleResolver,
        loadComponent: () =>
          import('@app/public/services/public-service-detail.component').then(
            (m) => m.PublicServiceDetailComponent
          ),
      },
      {
        path: 'cursos',
        redirectTo: 'academy',
        pathMatch: 'full'
      },
      {
        title: 'Cursos de Reparación de Celulares y Oficios | Arecofix Academy',
        path: 'academy',
        loadComponent: () =>
          import('@app/public/cursos/cursos').then(
            (m) => m.CursosComponent
          ),
        data: {
          seo: {
            title: 'Cursos de Reparación de Celulares y Oficios | Arecofix Academy',
            description: 'Convertite en técnico profesional. Cursos presenciales de reparación de celulares, soldadura y electrónica aplicada en Marcos Paz. Certificación y salida laboral.',
            keywords: 'cursos reparacion de celulares, curso microsoldadura, cursos oficios marcos paz, arecofix academy',
            imageUrl: 'https://arecofix.com.ar/assets/img/cursos/academy/academy.jpg',
            type: 'website'
          }
        }
      },
      {
        title: 'Mi Academia',
        path: 'academy/mis-cursos',
        canActivate: [authGuard],
        loadComponent: () =>
          import('@app/public/cursos/my-courses/student-my-courses-page').then(
            (m) => m.StudentMyCoursesPage
          ),
      },
      {
        title: 'Proponer Curso',
        path: 'academy/create',
        loadComponent: () =>
          import('@app/public/cursos/create-course/create-course.component').then(
            (m) => m.CreateCourseComponent
          ),
      },
      {
        title: 'Campus Virtual',
        path: 'academy/:slug/aula',
        canActivate: [authGuard],
        loadComponent: () =>
          import('@app/public/cursos/campus/student-campus-page').then(
            (m) => m.StudentCampusPage
          ),
      },
      {
        title: 'Detalle del Curso',
        path: 'academy/:slug',
        loadComponent: () =>
          import('@app/public/cursos/course-detail/course-detail.component').then(
            (m) => m.CourseDetailComponent
          ),
      },
      {
        title: 'Certificado de Finalización',
        path: 'academy/cert/:id',
        loadComponent: () =>
          import('@app/public/cursos/certificate/certificate-page.component').then(
            (m) => m.CertificatePageComponent
          ),
      },
      {
        title: 'Validación de Certificado',
        path: 'academy/certificado/:id',
        loadComponent: () =>
          import('@app/public/cursos/certificate-validation/certificate-validation.page').then(
            (m) => m.CertificateValidationPage
          ),
      },
      {
        title: 'Verificación Oficial de Certificado | Arecofix Academy',
        path: 'academy/verify/:id',
        loadComponent: () =>
          import('@app/public/cursos/certificate-validation/certificate-validation.page').then(
            (m) => m.CertificateValidationPage
          ),
      },
      {
        title: 'Checkout',
        path: 'checkout',
        loadComponent: () =>
          import('@app/public/checkout/checkout-page').then(
            (m) => m.CheckoutPage
          ),
      },
      {
        title: 'Pago Aprobado',
        path: 'checkout/success',
        loadComponent: () =>
          import('@app/public/checkout/checkout-page').then(
            (m) => m.CheckoutPage
          ),
      },
      {
        title: 'Pago Rechazado',
        path: 'checkout/failure',
        loadComponent: () =>
          import('@app/public/checkout/checkout-page').then(
            (m) => m.CheckoutPage
          ),
      },
      {
        title: 'Pago Pendiente',
        path: 'checkout/pending',
        loadComponent: () =>
          import('@app/public/checkout/checkout-page').then(
            (m) => m.CheckoutPage
          ),
      },

      {
        path: 'posts/servicio-tecnico-de-celulares-en-marcos-paz',
        redirectTo: 'celular',
        pathMatch: 'full'
      },
      {
        title: 'Blog Post',
        path: 'posts/:slug',
        loadComponent: () =>
          import('@app/public/posts/post-page').then(
            (m) => m.PostPage
          ),
      },
      {
        title: 'Seguimiento de Reparación',
        path: 'tracking',
        loadComponent: () =>
          import('@app/public/tracking/tracking-page').then(
            (m) => m.TrackingPage
          ),
        data: {
          seo: {
            title: 'Seguimiento de Reparación de tu Dispositivo | Arecofix',
            description: 'Ingresa tu código para conocer el estado actual de la reparación de tu celular o equipo. Información detallada y en tiempo real.',
            imageUrl: 'assets/img/branding/og-tracking.png',
            keywords: 'seguimiento de reparacion, estado de reparacion, arecofix tracking, seguimiento celular'
          }
        }
      },
      {
        title: 'Seguimiento de Reparación',
        path: 'tracking/:code',
        resolve: { trackingData: trackingSeoResolver },
        loadComponent: () =>
          import('@app/public/tracking/tracking-page').then(
            (m) => m.TrackingPage
          ),
        data: {
          seo: {
            title: 'Seguimiento de Reparación | Arecofix',
            description: 'Consultá el estado de tu reparación en tiempo real con tu código de seguimiento.',
            imageUrl: 'assets/img/branding/og-tracking.png'
          }
        }
      },
      {
        title: 'Política de Privacidad',
        path: 'privacy',
        loadComponent: () =>
          import('@app/public/privacy/privacy.component').then(
            (m) => m.PrivacyComponent
          ),
        data: {
          seo: {
            title: 'Política de Privacidad | Arecofix',
            description: 'Conocé cómo protegemos tus datos y tu privacidad en Arecofix.',
            imageUrl: 'assets/img/branding/inicio.jpg'
          }
        }
      },
      {
        title: 'Términos y Condiciones',
        path: 'terms',
        loadComponent: () =>
          import('@app/public/terms/terms.component').then(
            (m) => m.TermsComponent
          ),
        data: {
          seo: {
            title: 'Términos y Condiciones | Arecofix',
            description: 'Términos y condiciones de uso de nuestros servicios y sitio web.',
            imageUrl: 'assets/img/branding/inicio.webp'
          }
        }
      },
      {
        title: 'Blog',
        path: 'blog',
        loadComponent: () =>
          import('@app/public/blog/blog.component').then(
            (m) => m.BlogComponent
          ),
        data: {
          seo: {
            title: 'Blog de Tecnología | Arecofix',
            description: 'Noticias, guías y tutoriales sobre tecnología, reparaciones y desarrollo de software.',
            imageUrl: 'assets/img/branding/inicio.webp',
            type: 'website'
          }
        }
      },
      {
        title: 'Crear Publicación',
        path: 'blog/create',
        loadComponent: () =>
          import('@app/public/blog/create-post/create-post.component').then(
            (m) => m.CreatePostComponent
          ),
      },
      {
        title: 'Protocolo de Diagnóstico | Arecofix',
        path: 'diagnostico',
        loadComponent: () =>
          import('@app/admin/repairs/protocol/diagnostic-protocol-page').then(
            (m) => m.DiagnosticProtocolPage
          ),
        data: {
          seo: {
            title: 'Protocolo de Diagnóstico de Celulares | Arecofix',
            description: 'Guía interactiva paso a paso para diagnosticar fallas en celulares. Detectá problemas de encendido, carga, audio, señal y software.',
            imageUrl: 'assets/img/branding/inicio.jpg',
            keywords: 'diagnostico celulares, protocolo reparacion, fallas celular, no enciende, no carga, sin señal, reparacion moviles'
          }
        }
      },
      {
        title: 'Mapa del Sitio',
        path: 'sitemap',
        loadComponent: () =>
          import('@app/public/sitemap/sitemap.component').then(
            (m) => m.SitemapComponent
          ),
      },
      {
        title: 'FixTécnicos',
        path: 'fixtecnicos',
        loadComponent: () =>
          import('@app/public/fixtecnicos/fixtecnicos.component').then(
            (m) => m.FixtecnicosComponent
          ),
        data: {
          seo: {
            title: 'Comunidad FixTécnicos | Arecofix',
            description: 'Recursos y herramientas exclusivas para técnicos reparadores.',
            imageUrl: 'assets/img/branding/inicio.webp'
          }
        }
      },
      {
        title: 'Centro de Recursos',
        path: 'recursos',
        loadComponent: () =>
          import('@app/public/recursos/recursos.component').then(
            (m) => m.RecursosComponent
          ),
        data: {
          seo: {
            title: 'Centro de Recursos | Arecofix',
            description: 'Descargas, drivers y manuales para reparaciones y software.',
            imageUrl: 'assets/img/branding/inicio.webp'
          }
        }
      },
      {
        title: 'Electricista Matriculado en Marcos paz - Electricistas Industriales',
        path: 'Electricista',
        loadComponent: () => import('@app/public/electricista/pages/home/electricista-home.component').then(m => m.ZonaNorteHomeComponent),
        canActivate: [TenantIsolationGuard],
        children: [
          {
            path: '',
            loadComponent: () =>
              import('@app/public/electricista/pages/home/electricista-home.component')
                .then(m => m.ZonaNorteHomeComponent),
            data: {
              title: 'Arecofix | Plomería y Electricidad Domiciliaria',
              seo: {
                title: 'Electricistas | Plomería e Instalaciones Electricas en Zona Oeste',
                description: 'Especialistas en instalaciones electricas, Tableros, Enchufes, Cables de Tension y Electricidad Trifase. 15 años de experiencia. Servicio en todo el país.',
                imageUrl: 'assets/img/branches/Electricista/inicio.webp',
                keywords: 'Especialistas en instalaciones electricas, Tableros, Enchufes, Cables de Tension y Electricidad Trifase. 15 años de experiencia',
                type: 'website'
              }
            }
          },
          {
            path: 'servicios',
            loadComponent: () =>
              import('@app/public/electricista/pages/servicios/electricista-servicios.component')
                .then(m => m.ZonaNorteServiciosComponent),
            data: {
              title: 'Servicios | Arecofix Electricista Domiciliario',
              seo: {
                title: 'Nuestros Servicios | arecofix',
                description: 'Conocé todos nuestros servicios: teloarreglo, HogarSoluciones, Soluciones del Hogar',
                imageUrl: 'assets/img/branches/inicio.webp'
              }
            }
          },
          {
            path: 'galeria',
            loadComponent: () =>
              import('@app/public/electricista/pages/galeria/electricista-galeria.component')
                .then(m => m.ZonaNorteGaleriaComponent),
            data: {
              title: 'Galería | Arecofix',
              seo: {
                title: 'Galería de Trabajos | arecofix',
                description: 'Mirá nuestros trabajos realizados: hoteles 5 estrellas, consorcios, residencias y más.',
                imageUrl: 'assets/img/branches/inicio.webp'
              }
            }
          },
          {
            path: 'nosotros',
            loadComponent: () =>
              import('@app/public/electricista/pages/nosotros/electricista-nosotros.component')
                .then(m => m.ZonaNorteNosotrosComponent),
            data: {
              title: 'Nosotros | Arecofix',
              seo: {
                title: 'Sobre Nosotros | hogar soluciones',
                description: 'Conocé nuestra historia, 15 años de experiencia y por qué somos líderes en enlozado y restauración de baños.',
                imageUrl: 'assets/img/branches/Electricista/nosotros-hero.jpg'
              }
            }
          },
          {
            path: 'productos',
            loadComponent: () =>
              import('@app/public/electricista/pages/productos/electricista-productos.component')
                .then(m => m.ZonaNorteProductosComponent),
            data: {
              title: 'Productos | Arecofix',
              seo: {
                title: 'Nuestros Productos | Arecofix',
                description: 'Productos profesionales de alta calidad para enlozado, restauración y mantenimiento de baños y pisos.',
                imageUrl: 'assets/img/branches/Electricista/productos-hero.jpg'
              }
            }
          },
          {
            path: 'contacto',
            loadComponent: () =>
              import('@app/public/electricista/pages/contacto/electricista-contacto.component')
                .then(m => m.ZonaNorteContactoComponent),
            data: {
              title: 'Contacto | Arecofix',
              seo: {
                title: 'Contacto | Arecofix',
                description: 'Contactanos para tu presupuesto de enlozado de bañeras, restauración de sanitarios o pulido de parquet. Beazley 3735, Pompeya.',
                imageUrl: 'assets/img/branches/Electricista/contacto-hero.jpg'
              }
            }
          }
        ]
      },
    ],
  },
];

export default publicRoutes;
