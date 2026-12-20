import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FragmentScrollDirective } from '@app/shared/directives/fragment-scroll.directive';
import type {
  BenefitViewModel,
  HeroViewModel,
} from '../academy-catalog.viewmodel';

interface HeroBullet {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly href?: string;
  readonly external?: boolean;
}

interface HeroMedia {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
  readonly width: number;
  readonly height: number;
  readonly aspectClass: string;
}

interface HeroCtaView {
  readonly label: string;
  readonly href: string;
  readonly icon: string;
  readonly external: boolean;
}

/* --------------------------------------------------------------------------
   Mappers puros (sin dependencias de Angular: fáciles de testear)
   -------------------------------------------------------------------------- */

function collapse(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function fixSpelling(value: string): string {
  return value
    .replace(/\barea\b/gi, 'área')
    .replace(/\bmas\b/gi, 'más')
    .replace(/\bcomo\b/gi, 'cómo');
}

function normalizeEyebrow(raw: string): string {
  const text = collapse(raw);
  if (!text || /\bvirtual\b/i.test(text)) {
    return 'Formación técnica presencial y campus online';
  }
  return text;
}

function limitSubtitle(raw: string, maxChars = 190): string {
  const text = fixSpelling(collapse(raw));
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const cut = slice.lastIndexOf(' ');
  const base = (cut > maxChars * 0.65 ? slice.slice(0, cut) : slice).replace(
    /[\s,.;:]+$/,
    '',
  );
  return `${base}.`;
}

function mapQuickFacts(
  facts: readonly string[] | null | undefined,
): HeroBullet[] {
  const source =
    Array.isArray(facts) && facts.length > 0
      ? facts
      : [
        'Presencial en Marcos Paz',
        'Práctica real en taller',
        'Certificado verificable',
      ];

  const mapped: HeroBullet[] = [];

  for (const raw of source) {
    const label = collapse(raw);
    if (!label) continue;

    const lower = label.toLowerCase();

    if (/11\s*2596\s*0900|atenci[oó]n|tel[eé]fono|whatsapp/.test(lower)) {
      mapped.push({
        id: 'phone',
        label: 'Atención: 11 2596 0900',
        icon: 'fa-phone',
        href: 'tel:+5491125960900',
      });
      continue;
    }

    if (/presencial|marcos paz/.test(lower)) {
      mapped.push({
        id: 'presencial',
        label,
        icon: 'fa-location-dot',
      });
      continue;
    }

    if (/online|campus/.test(lower)) {
      mapped.push({
        id: 'online',
        label,
        icon: 'fa-laptop',
      });
      continue;
    }

    if (/taller|pr[aá]ctica/.test(lower)) {
      mapped.push({
        id: 'taller',
        label,
        icon: 'fa-screwdriver-wrench',
      });
      continue;
    }

    if (/certificad/.test(lower)) {
      mapped.push({
        id: 'certificado',
        label,
        icon: 'fa-certificate',
      });
      continue;
    }

    mapped.push({
      id: `fact-${mapped.length}`,
      label,
      icon: 'fa-circle-check',
    });
  }

  return mapped.slice(0, 4);
}

function mapCta(
  raw: { label?: string; href?: string } | null | undefined,
  fallback: HeroCtaView,
): HeroCtaView {
  const href = collapse(raw?.href) || fallback.href;
  const label = collapse(raw?.label) || fallback.label;
  const isAnchor = href.startsWith('#');
  const external = /^https?:\/\//i.test(href);

  return {
    label,
    href,
    external,
    icon: isAnchor ? 'fa-arrow-down' : 'fa-arrow-right',
  };
}

function resolveMedia(hero: HeroViewModel): HeroMedia {
  const rawSrc = collapse(hero.portraitSrc);
  const isTeacherPortrait = /profesor\.webp/i.test(rawSrc) || !rawSrc;

  return {
    src: rawSrc || 'assets/img/cursos/profesor.webp',
    alt:
      collapse(hero.portraitAlt) ||
      'Ezequiel Enrico Areco, técnico en microsoldadura y docente de Arecofix Academy, en su taller',
    caption:
      collapse(hero.portraitCaption) ||
      'Ezequiel Enrico Areco · Técnico en microsoldadura y docente',
    // La imagen real profesor.webp mide 1178×785 (ratio 3:2).
    // Antes se declaraba 480×600 (vertical), lo que generaba CLS y letterboxing.
    width: 1178,
    height: 785,
    aspectClass: isTeacherPortrait ? 'aspect-[3/2]' : 'aspect-[16/10]',
  };
}

/* --------------------------------------------------------------------------
   Componente
   -------------------------------------------------------------------------- */

@Component({
  selector: 'app-home-hero',
  standalone: true,
  imports: [FragmentScrollDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-hero.component.html',
})
export class HomeHeroComponent {
  readonly hero = input.required<HeroViewModel>();
  readonly benefits = input<readonly BenefitViewModel[]>([]);

  readonly eyebrow = computed(() => normalizeEyebrow(this.hero().eyebrow));

  readonly titleLead = computed(() => {
    const raw = collapse(this.hero().titleLead);
    return raw || 'Aprendé un oficio técnico';
  });

  readonly titleAccent = computed(() => {
    const raw = collapse(this.hero().titleAccent);
    return raw || 'con salida laboral real';
  });

  readonly subtitle = computed(() => {
    const raw = collapse(this.hero().subtitle);
    const fallback =
      'Cursos de reparación de celulares, electricidad y oficios digitales con práctica real en taller, grupos reducidos y certificado verificable.';
    return limitSubtitle(raw || fallback, 190);
  });

  readonly primaryCta = computed<HeroCtaView>(() =>
    mapCta(this.hero().primaryCta, {
      label: 'Ver cursos disponibles',
      href: '#catalogo',
      icon: 'fa-arrow-down',
      external: false,
    }),
  );

  readonly secondaryCta = computed<HeroCtaView>(() =>
    mapCta(this.hero().secondaryCta, {
      label: 'Consultar por WhatsApp',
      href: 'https://wa.me/5491125960900',
      icon: 'fa-whatsapp',
      external: true,
    }),
  );

  readonly quickBullets = computed(() =>
    mapQuickFacts(this.hero().quickFacts),
  );

  readonly media = computed(() => resolveMedia(this.hero()));

  readonly benefitItems = computed<readonly BenefitViewModel[]>(() => {
    const items = this.benefits();
    if (Array.isArray(items) && items.length > 0) return items;

    return [
      {
        icon: 'fa-certificate',
        title: 'Certificación verificable',
        description:
          'Al completar el cursado recibís un certificado digital con enlace de verificación.',
      },
      {
        icon: 'fa-screwdriver-wrench',
        title: 'Práctica real en taller',
        description:
          'Trabajás con equipos, instrumental de banco y casos reales desde el primer encuentro.',
      },
      {
        icon: 'fa-people-group',
        title: 'Grupos reducidos',
        description:
          'Cupos chicos y acompañamiento docente para resolver dudas en el momento.',
      },
      {
        icon: 'fa-briefcase',
        title: 'Salida laboral concreta',
        description:
          'Te formamos para integrar un servicio técnico o abrir tu propio emprendimiento.',
      },
    ];
  });
}