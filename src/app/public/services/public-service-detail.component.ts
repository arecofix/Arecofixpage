import { Component, inject, OnInit, OnDestroy, signal, computed, ChangeDetectionStrategy, DOCUMENT } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';
import { ServicePublicDto } from '@app/features/services/domain/dtos/service.dto';
import { BlockRendererComponent } from '@app/shared/components/block-renderer/block-renderer.component';
import { normalizeIconClass } from '@app/features/services/domain/utils/icon.utils';
import { environment } from '@env/environment';

@Component({
  selector: 'app-public-service-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, BlockRendererComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './public-service-detail.component.html',
})
export class PublicServiceDetailComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private servicesApp = inject(ServicesApplicationService);
  private titleService = inject(Title);
  private metaService = inject(Meta);
  private document = inject(DOCUMENT);

  service = signal<ServicePublicDto | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  serviceIcon = computed(() => normalizeIconClass(this.service()?.icon, 'fa-tools'));

  private jsonLdScript: HTMLScriptElement | null = null;
  private canonicalLink: HTMLLinkElement | null = null;

  async ngOnInit(): Promise<void> {
    this.route.paramMap.subscribe(async params => {
      const slug = params.get('slug');
      if (slug) {
        await this.loadService(slug);
      }
    });
  }

  ngOnDestroy(): void {
    this.cleanupHeadTags();
  }

  async loadService(slug: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.service.set(null);
    this.cleanupHeadTags();

    try {
      const siteUrl = environment.baseUrl || 'https://arecofix.com.ar';
      const result = await this.servicesApp.getPublicServiceBySlug(slug, siteUrl);

      if (result.type === 'redirect') {
        await this.router.navigate(['/servicios', result.targetSlug], { replaceUrl: true });
        return;
      }

      if (result.type === 'found') {
        this.service.set(result.data);
        this.applySeo(result.data, siteUrl);
        return;
      }

      this.applyNotFoundSeo();
    } catch (err: unknown) {
      console.error('Error cargando landing de servicio:', err);
      this.error.set('No se pudo cargar la información del servicio.');
    } finally {
      this.loading.set(false);
    }
  }

  priceText(s: ServicePublicDto): string {
    const formatted = (s.price_formatted || '').trim();
    if (
      s.base_price === null ||
      s.base_price === undefined ||
      s.base_price <= 0 ||
      !formatted ||
      /^(consultar|a cotizar|a convenir)$/i.test(formatted)
    ) {
      return 'A cotizar';
    }
    return formatted;
  }

  durationText(s: ServicePublicDto): string {
    const m = s.duration_minutes;
    if (!m || m <= 0) return '';
    if (m >= 1440) return `${Math.round(m / 1440)} d`;
    if (m >= 60) {
      const hours = Math.floor(m / 60);
      const minutes = m % 60;
      return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
    }
    return `${m} min`;
  }

  whatsAppLink(s: ServicePublicDto): string {
    const phone = '5491125960900';
    const message = `Hola Arecofix! Quiero consultar por el servicio "${s.name}". ¿Me pasás un presupuesto?`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  }

  featureIcon(icon: string | null | undefined): string {
    return normalizeIconClass(icon, 'fa-check-circle');
  }

  private applyNotFoundSeo(): void {
    this.error.set('El servicio solicitado no existe o no se encuentra disponible.');
    this.titleService.setTitle('Servicio no encontrado | Arecofix');
    this.metaService.updateTag({
      name: 'description',
      content: 'El servicio solicitado no existe o no se encuentra disponible.',
    });
  }

  private applySeo(data: ServicePublicDto, siteUrl: string): void {
    const seoTitle = data.seo_title || `${data.name} en Marcos Paz | Arecofix`;
    const seoDesc = data.seo_description || data.short_description || `Servicio profesional de ${data.name} en Marcos Paz.`;
    const canonical = (data.canonical_url?.trim() || `${siteUrl}/servicios/${data.slug}`).replace(/\/+$/, '');

    // Title & Meta Description
    this.titleService.setTitle(seoTitle);
    this.metaService.updateTag({ name: 'description', content: seoDesc });
    this.metaService.updateTag({ name: 'keywords', content: `${data.name}, servicio técnico, marcos paz, arecofix, soporte tecnológico` });

    // Open Graph
    this.metaService.updateTag({ property: 'og:title', content: seoTitle });
    this.metaService.updateTag({ property: 'og:description', content: seoDesc });
    this.metaService.updateTag({ property: 'og:url', content: canonical });
    this.metaService.updateTag({ property: 'og:type', content: 'website' });
    if (data.og_image_url) {
      this.metaService.updateTag({ property: 'og:image', content: data.og_image_url });
    } else {
      this.metaService.removeTag('property="og:image"');
    }

    // Twitter
    this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.metaService.updateTag({ name: 'twitter:title', content: seoTitle });
    this.metaService.updateTag({ name: 'twitter:description', content: seoDesc });

    // Canonical Link without trailing slash
    this.setCanonicalUrl(canonical);

    // Schema.org JSON-LD
    if (data.schema_org) {
      this.setJsonLd(data.schema_org);
    }
  }

  private setCanonicalUrl(url: string): void {
    const cleanUrl = url.replace(/\/+$/, '');
    const existing = this.document.querySelector('link[rel="canonical"]');
    if (existing) {
      existing.setAttribute('href', cleanUrl);
      this.canonicalLink = existing as HTMLLinkElement;
    } else {
      this.canonicalLink = this.document.createElement('link');
      this.canonicalLink.setAttribute('rel', 'canonical');
      this.canonicalLink.setAttribute('href', cleanUrl);
      this.document.head.appendChild(this.canonicalLink);
    }
  }

  private setJsonLd(schema: Record<string, any>): void {
    if (this.jsonLdScript && this.jsonLdScript.parentNode) {
      this.jsonLdScript.parentNode.removeChild(this.jsonLdScript);
    }

    this.jsonLdScript = this.document.createElement('script');
    this.jsonLdScript.type = 'application/ld+json';
    this.jsonLdScript.text = JSON.stringify(schema);
    this.document.head.appendChild(this.jsonLdScript);
  }

  private cleanupHeadTags(): void {
    if (this.jsonLdScript && this.jsonLdScript.parentNode) {
      this.jsonLdScript.parentNode.removeChild(this.jsonLdScript);
      this.jsonLdScript = null;
    }
    if (this.canonicalLink && this.canonicalLink.parentNode) {
      this.canonicalLink.parentNode.removeChild(this.canonicalLink);
      this.canonicalLink = null;
    }
  }
}
