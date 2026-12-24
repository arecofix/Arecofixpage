import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { PublicServiceDetailComponent } from './public-service-detail.component';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';
import { ServicePublicDto } from '@app/features/services/domain/dtos/service.dto';

describe('PublicServiceDetailComponent', () => {
  let component: PublicServiceDetailComponent;
  let fixture: ComponentFixture<PublicServiceDetailComponent>;
  let servicesAppMock: { getPublicServiceBySlug: jest.Mock };

  const publicService: ServicePublicDto = {
    id: 'svc-tv',
    name: 'Reparación de Televisores',
    slug: 'reparacion-tv',
    icon: 'fas fa-tv',
    short_description: 'Diagnóstico técnico de televisores.',
    long_description: null,
    base_price: 49000,
    price_formatted: '$ 49.000,00',
    price_currency: 'ARS',
    duration_minutes: 90,
    is_quotable: false,
    is_bookable: true,
    template_slug: 'landing-v1',
    hero_image_url: 'https://cdn.arecofix.com.ar/tv.jpg',
    seo_title: 'Reparación de Televisores | Arecofix',
    seo_description: 'Diagnóstico técnico de televisores en Marcos Paz.',
    canonical_url: 'https://arecofix.com.ar/servicios/reparacion-tv',
    og_image_url: null,
    published_at: null,
    features: [
      { id: 'f1', label: 'Diagnóstico gratis', icon: 'fas fa-check' },
    ],
    blocks: [],
    schema_org: { '@context': 'https://schema.org' },
  };

  beforeEach(async () => {
    servicesAppMock = {
      getPublicServiceBySlug: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [PublicServiceDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ServicesApplicationService, useValue: servicesAppMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PublicServiceDetailComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('should show a uniform not-found state for unknown slugs', async () => {
    servicesAppMock.getPublicServiceBySlug.mockResolvedValue({ type: 'not_found' });

    await component.loadService('slug-inexistente');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.service()).toBeNull();
    expect(component.error()).toBe('El servicio solicitado no existe o no se encuentra disponible.');
    expect(TestBed.inject(Title).getTitle()).toBe('Servicio no encontrado | Arecofix');
    expect(compiled.textContent).toContain('Servicio no disponible');
    expect(compiled.textContent).not.toContain('90 días');
  });

  it('should render admin-managed fallback content when no blocks are configured', async () => {
    servicesAppMock.getPublicServiceBySlug.mockResolvedValue({ type: 'found', data: publicService });

    await component.loadService('reparacion-tv');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.service()).toEqual(publicService);
    expect(compiled.querySelector('h1')?.textContent).toContain('Reparación de Televisores');
    expect(compiled.textContent).toContain('Diagnóstico técnico de televisores.');
    expect(compiled.textContent).toContain('Diagnóstico gratis');
    expect(compiled.textContent).toContain('$ 49.000,00');
    expect(compiled.textContent).toContain('1 h 30 min');
    expect(component.priceText(publicService)).toBe('$ 49.000,00');
    expect(component.featureIcon('fas fa-check')).toBe('fa-check');
    expect(component.serviceIcon()).toBe('fa-tv');
    expect(TestBed.inject(Title).getTitle()).toBe('Reparación de Televisores | Arecofix');
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
    expect(canonical).toBe('https://arecofix.com.ar/servicios/reparacion-tv');
  });

  it('should return a quote label when the service has no fixed price', () => {
    expect(
      component.priceText({
        ...publicService,
        base_price: null,
        price_formatted: 'Consultar',
      })
    ).toBe('A cotizar');
    expect(
      component.priceText({
        ...publicService,
        base_price: 0,
        price_formatted: '$ 0,00',
      })
    ).toBe('A cotizar');
  });
});
