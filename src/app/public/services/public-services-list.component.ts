import {
  Component, inject, OnInit, signal, computed, ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';
import { ServiceDto } from '@app/features/services/domain/dtos/service.dto';
import { normalizeIconClass } from '@app/features/services/domain/utils/icon.utils';

/* ============================================================
 *  Modelo enriquecido (campos opcionales -> fallback en adapter)
 * ============================================================ */
export type ServiceCategory =
  | 'consolas' | 'notebooks' | 'software'
  | 'hardware' | 'celulares' | 'electronica';

export interface ServiceItem extends ServiceDto {
  category: ServiceCategory;
  highlights?: string[];
  warranty_days?: number;
  price_prefix?: string;               // ej. "Desde ", "" si es fijo
  whatsapp_prefill?: string;           // mensaje prearmado (override)
  gallery_urls?: string[];
  hero_image_url?: string | null;
  icon?: string | null;
  urgency_label?: string;              // "Turno disponible" / "A cotizar" / "Precio fijo"
  estimated_time_label?: string;       // "Mismo día", "24-48 h", etc.
  social_proof?: { rating: number; reviews: number };
}

interface CategoryTheme {
  label: string;
  icon: string;
  gradient: string;
  chipActive: string;
}

interface CategoryChip {
  key: ServiceCategory | 'all';
  label: string;
  icon: string;
  count: number;
}

/* ============================================================
 *  Config de categorías (los strings literales permiten que
 *  Tailwind los detecte al escanear el .ts)
 * ============================================================ */
const CATEGORY_THEME: Record<ServiceCategory, CategoryTheme> = {
  consolas: { label: 'Consolas', icon: 'fa-gamepad', gradient: 'from-indigo-600 to-purple-900', chipActive: 'bg-indigo-600 text-white border-indigo-600' },
  notebooks: { label: 'Notebooks', icon: 'fa-laptop', gradient: 'from-sky-600 to-blue-900', chipActive: 'bg-sky-600 text-white border-sky-600' },
  software: { label: 'Software', icon: 'fa-code', gradient: 'from-emerald-600 to-teal-900', chipActive: 'bg-emerald-600 text-white border-emerald-600' },
  hardware: { label: 'Hardware', icon: 'fa-microchip', gradient: 'from-slate-700 to-gray-900', chipActive: 'bg-slate-700 text-white border-slate-700' },
  celulares: { label: 'Celulares', icon: 'fa-mobile-alt', gradient: 'from-rose-600 to-pink-900', chipActive: 'bg-rose-600 text-white border-rose-600' },
  electronica: { label: 'Electrónica', icon: 'fa-bolt', gradient: 'from-amber-600 to-orange-900', chipActive: 'bg-amber-600 text-white border-amber-600' },
};

const WHATSAPP_PHONE = '5491125960900';

/** Adapter heurístico: infiere categoría si el backend no la manda */
function inferCategory(raw: Pick<ServiceDto, 'name' | 'slug' | 'category_name'>): ServiceCategory {
  const text = `${raw.name} ${raw.slug} ${raw.category_name ?? ''}`.toLowerCase();
  if (/consola|playstation|xbox|nintendo|\bps5\b|\bps4\b/.test(text)) return 'consolas';
  if (/notebook|laptop|macbook/.test(text)) return 'notebooks';
  if (/celular|tablet|iphone|samsung|m[oó]dulo|pantalla/.test(text)) return 'celulares';
  if (/software|consultor|desarrollo|app|sistema|auditor/.test(text)) return 'software';
  if (/micro|electr[oó]n|soldadura|componente/.test(text)) return 'electronica';
  return 'hardware';
}

/* ============================================================
 *  Componente
 * ============================================================ */
@Component({
  selector: 'app-public-services-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './public-services-list.component.html',
})
export class PublicServicesListComponent implements OnInit {
  private servicesApp = inject(ServicesApplicationService);
  private titleService = inject(Title);
  private metaService = inject(Meta);

  /* ---- estado base ---- */
  services = signal<ServiceDto[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  /* ---- filtros (signals) ---- */
  searchQuery = signal('');
  activeCategory = signal<ServiceCategory | 'all'>('all');

  /* ---- expuesto al template ---- */
  readonly themes = CATEGORY_THEME;

  /* ---- computed: adapter + filtros ---- */
  private enriched = computed<ServiceItem[]>(() =>
    this.services().map(dto => this.enrich(dto))
  );

  categories = computed<CategoryChip[]>(() => {
    const counts = new Map<ServiceCategory, number>();
    for (const s of this.enriched()) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);

    const chips: CategoryChip[] = [{
      key: 'all', label: 'Todos', icon: 'fa-layer-group', count: this.enriched().length,
    }];
    (Object.keys(CATEGORY_THEME) as ServiceCategory[]).forEach(key => {
      const c = counts.get(key) ?? 0;
      if (c > 0) chips.push({ key, label: CATEGORY_THEME[key].label, icon: CATEGORY_THEME[key].icon, count: c });
    });
    return chips;
  });

  filtered = computed<ServiceItem[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.activeCategory();
    return this.enriched().filter(s => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (!q) return true;
      const haystack = [
        s.name, s.slug, s.short_description ?? '', (s.highlights ?? []).join(' '),
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  });

  /* ---- lifecycle ---- */
  async ngOnInit(): Promise<void> {
    this.setSeoMeta();
    await this.loadServices();
  }

  private setSeoMeta(): void {
    this.titleService.setTitle('Servicios Profesionales de Tecnología y Reparación | Arecofix');
    this.metaService.updateTag({
      name: 'description',
      content: 'Catálogo de servicios Arecofix en Marcos Paz: reparación técnica, software, redes y soporte IT. Conocé prestaciones, precios y tiempos estimados.',
    });
    this.metaService.updateTag({ property: 'og:title', content: 'Servicios Profesionales | Arecofix' });
    this.metaService.updateTag({ property: 'og:description', content: 'Conocé todos los servicios disponibles de Arecofix en Marcos Paz y consultá tu presupuesto.' });
    this.metaService.updateTag({ property: 'og:url', content: 'https://arecofix.com.ar/servicios' });
  }

  async loadServices(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.servicesApp.getPublicServices();
      this.services.set(data);
    } catch (err) {
      console.error('Error cargando servicios públicos:', err);
      this.error.set('No se pudieron cargar los servicios en este momento.');
    } finally {
      this.loading.set(false);
    }
  }

  /* ============================================================
   *  Adapter: DTO -> ServiceItem
   * ============================================================ */
  private enrich(dto: ServiceDto): ServiceItem {
    const extra = dto as Partial<ServiceItem>;
    const category = extra.category ?? inferCategory(dto);
    const features = Array.isArray(dto.features)
      ? dto.features.map(f => String(f).trim()).filter(Boolean)
      : [];
    const warrantyDays =
      typeof extra.warranty_days === 'number' && extra.warranty_days > 0
        ? extra.warranty_days
        : undefined;

    return {
      ...dto,
      category,
      highlights: features,
      warranty_days: warrantyDays,
      urgency_label: extra.urgency_label,
      estimated_time_label: extra.estimated_time_label,
      whatsapp_prefill: extra.whatsapp_prefill,
      gallery_urls: extra.gallery_urls,
      social_proof: extra.social_proof,
      hero_image_url: extra.hero_image_url ?? null,
      icon: normalizeIconClass(dto.icon, CATEGORY_THEME[category].icon),
      price_prefix: extra.price_prefix,
    };
  }

  /* ============================================================
   *  Helpers de template (evitan lógica compleja en HTML)
   * ============================================================ */
  private hasPrice(s: ServiceItem): boolean {
    if (typeof s.base_price === 'number') {
      return s.base_price > 0;
    }
    if (s.base_price === null) {
      return false;
    }
    const formatted = (s.price_formatted || '').trim();
    return !!formatted && !/^(consultar|a cotizar|a convenir)$/i.test(formatted);
  }

  isQuickTurn(s: ServiceItem): boolean {
    return s.is_bookable || (!s.is_quotable && this.hasPrice(s));
  }

  urgencyLabel(s: ServiceItem): string {
    if (s.urgency_label) return s.urgency_label;
    if (s.is_bookable) return 'Turno disponible';
    if (s.is_quotable || !this.hasPrice(s)) return 'A cotizar';
    return 'Precio fijo';
  }

  priceText(s: ServiceItem): string {
    if (!this.hasPrice(s)) return 'A cotizar';
    return `${s.price_prefix ?? 'Desde '}${s.price_formatted}`;
  }

  timeText(s: ServiceItem): string {
    if (s.estimated_time_label) return s.estimated_time_label;
    const m = s.duration_minutes;
    if (!m) return '';
    if (m >= 1440) {
      const days = Math.round(m / 1440);
      return `${days} d`;
    }
    if (m >= 60) {
      const hours = Math.floor(m / 60);
      const minutes = m % 60;
      return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
    }
    return `${m} min`;
  }

  serviceIcon(s: ServiceItem): string {
    return normalizeIconClass(s.icon, CATEGORY_THEME[s.category].icon);
  }

  mediaUrl(s: ServiceItem): string | null {
    const hero = s.hero_image_url?.trim();
    if (hero) return hero;
    const gallery = s.gallery_urls?.find(url => !!url?.trim());
    return gallery || null;
  }

  serviceCategoryLabel(s: ServiceItem): string {
    return s.category_name?.trim() || CATEGORY_THEME[s.category].label;
  }

  whatsAppLink(s?: ServiceItem): string {
    const base =
      s?.whatsapp_prefill ??
      (s
        ? `Hola Arecofix! Quiero consultar por el servicio "${s.name}". ¿Me pasás un presupuesto?`
        : 'Hola Arecofix! Quiero hacer una consulta sobre sus servicios técnicos.');
    return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(base)}`;
  }

  categoryLabel(c: ServiceCategory | 'all'): string {
    return c === 'all' ? 'Todas' : CATEGORY_THEME[c].label;
  }

  chipClass(c: ServiceCategory | 'all'): string {
    return c === 'all'
      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
      : CATEGORY_THEME[c].chipActive;
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.activeCategory.set('all');
  }
}