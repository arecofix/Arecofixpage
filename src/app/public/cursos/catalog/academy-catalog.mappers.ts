import { Course, CourseLevel } from '@app/features/courses/domain/entities/course.entity';

/* ==========================================================================
   ACADEMY CATALOG — mapeo puro, normalización de copy y reglas de catálogo
   Sin dependencias de Angular: se puede testear y reutilizar en SSR.
   ========================================================================== */

export type CourseCategoryId =
  | 'reparacion-celulares'
  | 'electricidad-electronica'
  | 'programacion-tecnologia'
  | 'productividad-emprendimiento'
  | 'idiomas-apoyo';

export type CategoryFilter = 'all' | CourseCategoryId;

export type CourseModality = 'presencial' | 'hibrido' | 'online';
export type ModalityFilter = 'all' | CourseModality;

export type CatalogLevel = 'basic' | 'intermediate' | 'advanced' | 'all_levels';
export type LevelFilter = 'all' | 'basic' | 'intermediate' | 'advanced';

export type DurationBucketId = 'hasta-1-mes' | '2-a-3-meses' | '4-a-6-meses' | 'a-confirmar';
export type DurationFilter = 'all' | DurationBucketId;

export type CatalogSortId = 'popular' | 'price-asc' | 'price-desc' | 'next-start' | 'alpha';

export interface CatalogOption<T extends string> {
  id: T;
  label: string;
}

export interface CatalogFacet<T extends string> extends CatalogOption<T> {
  count: number;
}

export interface CatalogFilters {
  searchQuery: string;
  category: CategoryFilter;
  modality: ModalityFilter;
  level: LevelFilter;
  duration: DurationFilter;
  maxPrice: number | null;
  sort: CatalogSortId;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  searchQuery: '',
  category: 'all',
  modality: 'all',
  level: 'all',
  duration: 'all',
  maxPrice: null,
  sort: 'popular',
};

export const CATEGORY_OPTIONS: readonly CatalogOption<CourseCategoryId>[] = [
  { id: 'reparacion-celulares', label: 'Reparación de celulares' },
  { id: 'electricidad-electronica', label: 'Electricidad y electrónica' },
  { id: 'programacion-tecnologia', label: 'Programación y tecnología' },
  { id: 'productividad-emprendimiento', label: 'Productividad y emprendimiento' },
  { id: 'idiomas-apoyo', label: 'Idiomas y apoyo académico' },
];

export const MODALITY_OPTIONS: readonly CatalogOption<CourseModality>[] = [
  { id: 'presencial', label: 'Presencial' },
  { id: 'hibrido', label: 'Híbrido' },
  { id: 'online', label: 'Online' },
];

export const LEVEL_OPTIONS: readonly CatalogOption<LevelFilter>[] = [
  { id: 'basic', label: 'Básico' },
  { id: 'intermediate', label: 'Intermedio' },
  { id: 'advanced', label: 'Avanzado' },
];

export const DURATION_OPTIONS: readonly CatalogOption<DurationBucketId>[] = [
  { id: 'hasta-1-mes', label: 'Hasta 1 mes' },
  { id: '2-a-3-meses', label: '2 a 3 meses' },
  { id: '4-a-6-meses', label: '4 a 6 meses' },
  { id: 'a-confirmar', label: 'A confirmar' },
];

export const SORT_OPTIONS: readonly CatalogOption<CatalogSortId>[] = [
  { id: 'popular', label: 'Más populares' },
  { id: 'price-asc', label: 'Precio: menor a mayor' },
  { id: 'price-desc', label: 'Precio: mayor a menor' },
  { id: 'next-start', label: 'Próximos inicios' },
  { id: 'alpha', label: 'Alfabético (A–Z)' },
];

export interface CatalogFacets {
  categories: CatalogFacet<CourseCategoryId>[];
  modalities: CatalogFacet<ModalityFilter>[];
  levels: CatalogFacet<LevelFilter>[];
  durations: CatalogFacet<DurationBucketId>[];
  priceCeiling: number;
}

export type CourseBadgeKind = 'level' | 'featured' | 'new';

export interface CourseBadge {
  kind: CourseBadgeKind;
  label: string;
  icon: string | null;
}

export interface CatalogSocialProof {
  ratingLabel: string;
  reviewsLabel: string;
  caption: string;
  ariaLabel: string;
}

export interface CatalogCourse {
  id: string;
  /** Slug crudo de la DB: se usa tal cual para navegar al detalle sin romper coincidencias. */
  detailSlug: string;
  title: string;
  summary: string;
  categoryId: CourseCategoryId;
  categoryLabel: string;
  level: CatalogLevel;
  levelLabel: string;
  modality: CourseModality;
  modalityLabel: string;
  durationLabel: string;
  durationBucket: DurationBucketId;
  scheduleLabel: string;
  nextStartLabel: string | null;
  startDate: string | null;
  currentPriceValue: number;
  priceLabel: string;
  previousPriceLabel: string | null;
  discountLabel: string | null;
  priceAriaLabel: string;
  imageUrl: string | null;
  imageAlt: string;
  badges: CourseBadge[];
  socialProof: CatalogSocialProof | null;
  isFeatured: boolean;
  isNew: boolean;
  /** Orden real derivado de datos editables (destacado + fecha de creación). */
  sortRank: number;
  /** Texto normalizado (sin diacríticos, minúsculas) para búsqueda libre y facetas. */
  searchText: string;
}

export interface MaterialSource {
  id: string;
  name: string;
  slug: string;
  price?: number | null;
  description?: string | null;
  image_url?: string | null;
  gallery_urls?: readonly string[] | null;
}

export interface CatalogMaterial {
  id: string;
  slug: string;
  name: string;
  summary: string | null;
  priceLabel: string;
  imageUrl: string;
  imageAlt: string;
}

/* --------------------------------------------------------------------------
   Identidad, contacto y prueba social real (fuente única del catálogo)
   -------------------------------------------------------------------------- */

export const ACADEMY_PHONE_DISPLAY = '11 2596 0900';
export const ACADEMY_PHONE_HREF = 'tel:+5491125960900';
export const ACADEMY_EMAIL = 'contacto@arecofix.com.ar';
export const ACADEMY_VENUE = 'Jorge Newbery 69, Marcos Paz, Buenos Aires';
export const ACADEMY_MAP_URL =
  'https://www.google.com/maps/search/?api=1&query=Jorge%20Newbery%2069%2C%20Marcos%20Paz%2C%20Buenos%20Aires';
export const ACADEMY_PORTRAIT_SRC = 'assets/img/cursos/profesor.webp';
export const FALLBACK_COURSE_IMAGE = 'assets/img/cursos/academy/cursos.jpeg';

/**
 * Resumen real de las 3 reseñas de alumnos de la Carrera Completa
 * (mismo fixture que alimenta la sección de opiniones de /academy/:slug).
 * No se inventan valoraciones ni cantidad de alumnos para el resto del catálogo.
 */
export const ACADEMY_REVIEW_SUMMARY = {
  ratingLabel: '4,9',
  reviewCount: 3,
  reviewsLabel: '3 opiniones',
  caption: 'Carrera Completa',
  detail: '4,9 de 5 según 3 opiniones de alumnos en la Carrera Completa',
} as const;

export interface CatalogPressMention {
  title: string;
  source: string;
  url: string;
  /** Ruta o URL de la miniatura (opcional). Si falta, la UI muestra un ícono. */
  image?: string;
}

/** Menciones públicas reales (Municipio de Marcos Paz y A1 Noticias). */
/** Menciones públicas reales (Municipio de Marcos Paz y A1 Noticias). */
/** Menciones públicas reales (Municipio de Marcos Paz y A1 Noticias). */
export const ACADEMY_PRESS: readonly CatalogPressMention[] = [
  {
    title: 'Jóvenes del programa Envión finalizaron el curso',
    source: 'Municipio de Marcos Paz',
    url: 'https://www.marcospaz-gob-ar.marcospaz.net/noticias/item/8551-j%C3%B3venes-del-programa-envi%C3%B3n-finalizaron-el-curso-de-reparaci%C3%B3n-de-celulares.html',
    // Cuando subas la miniatura a public/press/, descomentá:
    image: '/assets/img/cursos/alumno3.jpg',
  },
  {
    title: 'Alumnos de Envión se capacitan en reparación',
    source: 'A1 Noticias',
    url: 'https://a1noticias.com.ar/nota/9798/marcos-paz-jovenes-del-programa-envion-finalizaron-el-curso-de-reparacion-de-celulares',
    // Cuando subas la miniatura a public/press/, descomentá:
    image: '/assets/img/cursos/clase1.webp',
  },
];

const NEW_COURSE_WINDOW_MS = 45 * 24 * 60 * 60 * 1000;
const REVIEW_SUMMARY_TITLE = /^carrera completa/i;

/* --------------------------------------------------------------------------
   Helpers de texto y formato
   -------------------------------------------------------------------------- */

export function formatArs(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$ ${digits}`;
}

export function buildWhatsAppUrl(whatsappNumber: string, message: string): string {
  const digits = whatsappNumber.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeSearchQuery(value: string): string {
  return stripDiacritics(collapseWhitespace(value)).toLowerCase();
}

export function collapseWhitespace(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function capitalizeFirst(value: string): string {
  const text = collapseWhitespace(value);
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* --------------------------------------------------------------------------
   Normalización de campos del curso
   -------------------------------------------------------------------------- */

/**
 * Título derivado exclusivamente de la DB y editable desde el admin: solo se
 * normaliza el espaciado, sin corregir ortografía ni reemplazar por slugs.
 */
function cleanTitle(rawTitle: string): string {
  return collapseWhitespace(rawTitle);
}

function trimToLimit(value: string, limit: number): string {
  const text = collapseWhitespace(value);
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(' ');
  const base = (lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice).replace(/[\s,.;:]+$/, '');
  return `${base}…`;
}

/**
 * Resumen tomado del contenido editable en el admin. Se prioriza
 * `description` (campo que el formulario edita) y luego `short_description`,
 * para que una edición de descripción se refleje aunque exista un
 * short_description viejo en la DB.
 */
function cleanSummary(course: Course, title: string): string {
  const raw = collapseWhitespace(course.description || course.short_description || '');
  if (raw) return trimToLimit(raw, 170);
  return `Formación práctica en ${title} con acompañamiento docente en Arecofix Academy.`;
}

function normalizeLevel(rawLevel: CourseLevel | string | undefined): CatalogLevel {
  if (rawLevel === CourseLevel.BASIC || rawLevel === 'basic') return 'basic';
  if (rawLevel === CourseLevel.INTERMEDIATE || rawLevel === 'intermediate') return 'intermediate';
  if (rawLevel === CourseLevel.ADVANCED || rawLevel === 'advanced') return 'advanced';
  if (rawLevel === CourseLevel.ALL_LEVELS || rawLevel === 'all') return 'all_levels';
  return 'basic';
}

function getLevelLabel(level: CatalogLevel): string {
  switch (level) {
    case 'basic':
      return 'Básico';
    case 'intermediate':
      return 'Intermedio';
    case 'advanced':
      return 'Avanzado';
    case 'all_levels':
      return 'Todos los niveles';
  }
}

function resolveCategory(title: string, key: string, summary: string): CourseCategoryId {
  const haystack = stripDiacritics(`${title} ${key} ${summary}`).toLowerCase();

  if (/celular|iphone|tablet|android/.test(haystack)) return 'reparacion-celulares';
  if (/electricidad|electricista|automotriz|reparacion-ecu|camaras|videovigilancia|televisor|smart tv/.test(haystack)) {
    return 'electricidad-electronica';
  }
  if (/impresion 3d|angular|python|programacion|hacking|desarrollo web|software/.test(haystack)) {
    return 'programacion-tecnologia';
  }
  if (/excel|emprendedor|herramientas digitales|gestor del automotor|trading|cripto|finanzas|ofimatica/.test(haystack)) {
    return 'productividad-emprendimiento';
  }
  if (/ingles|idioma|matematic|apoyo|nivelacion/.test(haystack)) return 'idiomas-apoyo';
  return 'programacion-tecnologia';
}

function getCategoryLabel(categoryId: CourseCategoryId): string {
  const option = CATEGORY_OPTIONS.find((item) => item.id === categoryId);
  return option?.label ?? 'Formación técnica';
}

function resolveModality(rawSchedule: string, rawDescription: string): CourseModality {
  const schedule = stripDiacritics(collapseWhitespace(rawSchedule)).toLowerCase();
  if (/a convenir|a comvenir|seguimiento semanal/.test(schedule)) return 'hibrido';
  const description = stripDiacritics(collapseWhitespace(rawDescription)).toLowerCase();
  if (/totalmente virtual|100% online|clases virtuales|a distancia|modalidad online/.test(description)) {
    return 'online';
  }
  return 'presencial';
}

function getModalityLabel(modality: CourseModality): string {
  switch (modality) {
    case 'presencial':
      return 'Presencial';
    case 'hibrido':
      return 'Híbrido';
    case 'online':
      return 'Online';
  }
}

const WEEKDAY_TRANSLATIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bmondays?\b/gi, 'lunes'],
  [/\btuesdays?\b/gi, 'martes'],
  [/\bwednesdays?\b/gi, 'miércoles'],
  [/\bthursdays?\b/gi, 'jueves'],
  [/\bfridays?\b/gi, 'viernes'],
  [/\bsaturdays?\b/gi, 'sábados'],
  [/\bsundays?\b/gi, 'domingos'],
];

/** Normaliza horarios de la DB (inglés, “hs”, “a comvenir”, etc.) a un formato legible. */
export function normalizeSchedule(raw: string | null | undefined): string {
  let text = collapseWhitespace(raw).replace(/\ba\s+comvenir\b/gi, 'a convenir');
  if (!text) return 'Horario a confirmar';

  const lower = text.toLowerCase();
  if (/^a convenir\b/.test(lower)) {
    return capitalizeFirst(text.replace(/^a\s+convenir\b/i, 'Horario a convenir'));
  }
  if (/^seguimiento semanal\b/.test(lower)) {
    return 'Seguimiento semanal';
  }

  // Tildes faltantes en días escritos en minúscula desde la DB.
  text = text
    .replace(/\bmiercoles\b/gi, 'miércoles')
    .replace(/\bsabados\b/gi, 'sábados')
    .replace(/\bsabado\b/gi, 'sábado');

  for (const [pattern, replacement] of WEEKDAY_TRANSLATIONS) {
    text = text.replace(pattern, replacement);
  }

  // 6 PM / 11 am / 16:30 hs → formato 24 h con unidad “h”.
  text = text.replace(
    /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi,
    (_match: string, hourRaw: string, minutes: string | undefined, meridiem: string) => {
      const hour12 = Number(hourRaw) % 12;
      const hour = /pm/i.test(meridiem) ? hour12 + 12 : hour12 === 0 ? 12 : hour12;
      return minutes ? `${hour}:${minutes} h` : `${hour} h`;
    },
  );

  // “16 hs” / “4 horas” → “16 h”. Va antes de rangos y horas con dos puntos.
  text = text.replace(/\b(\d{1,2}(?::\d{2})?)\s*(?:hs?\.?|horas?)\b/gi, '$1 h');

  // “10:00” sin unidad → “10:00 h”.
  text = text.replace(/\b(\d{1,2}:\d{2})(?!\s*h\b)/gi, '$1 h');

  // “de 10 a 12” o “18 a 20” sin unidad → agrega “h” final.
  // Los lookaheads evitan recortar “12” a “1” cuando ya viene seguido de “h”.
  text = text.replace(
    /\b(\d{1,2})\s+a\s+(\d{1,2})(?!\d)(?!\s*h\b)/gi,
    '$1 a $2 h',
  );

  // “Lunes miércoles y viernes” → “Lunes, miércoles y viernes”.
  text = text.replace(
    /\b(lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)\s+(?=(lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)\b)/gi,
    '$1, ',
  );

  text = collapseWhitespace(text)
    .replace(/\s+,/g, ',')
    .replace(/\bh\s+h\b/gi, 'h')
    .toLowerCase();

  if (/^(lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)$/.test(text)) {
    return `${capitalizeFirst(text)} (horario a confirmar)`;
  }

  return capitalizeFirst(text);
}

function normalizeDuration(raw: string | null | undefined): { label: string; bucket: DurationBucketId } {
  const clean = collapseWhitespace(raw).toLowerCase();
  if (!clean) return { label: 'Duración a confirmar', bucket: 'a-confirmar' };
  const translated = clean
    .replace(/\bweeks?\b/g, 'semanas')
    .replace(/\bmonths?\b/g, 'meses')
    .replace(/\bhours?\b/g, 'horas');
  const label = capitalizeFirst(translated);
  const amountMatch = translated.match(/(\d+(?:[.,]\d+)?)/);
  const amount = amountMatch ? Number((amountMatch[1] ?? '').replace(',', '.')) : Number.NaN;

  if (!Number.isFinite(amount) || amount <= 0) {
    if (/hora|d[ií]a|semana/.test(translated)) return { label, bucket: 'hasta-1-mes' };
    return { label, bucket: 'a-confirmar' };
  }
  if (/semana/.test(translated)) {
    if (amount <= 4) return { label, bucket: 'hasta-1-mes' };
    if (amount <= 12) return { label, bucket: '2-a-3-meses' };
    return { label, bucket: '4-a-6-meses' };
  }
  if (/mes|meses/.test(translated)) {
    if (amount <= 1) return { label, bucket: 'hasta-1-mes' };
    if (amount <= 3) return { label, bucket: '2-a-3-meses' };
    return { label, bucket: '4-a-6-meses' };
  }
  if (/hora|d[ií]a/.test(translated)) return { label, bucket: 'hasta-1-mes' };
  return { label, bucket: 'a-confirmar' };
}

function parseStartDate(raw: string | null | undefined): { iso: string; label: string } | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = match[1] ?? '';
  const month = match[2] ?? '';
  const day = match[3] ?? '';
  if (!year || !month || !day) return null;
  return { iso: `${year}-${month}-${day}`, label: `Inicio ${day}/${month}/${year}` };
}

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function buildPricing(rawPrice: number, rawSalePrice: number | undefined): {
  currentPriceValue: number;
  priceLabel: string;
  previousPriceLabel: string | null;
  discountLabel: string | null;
  priceAriaLabel: string;
} {
  const regular = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0;
  const sale = typeof rawSalePrice === 'number' && Number.isFinite(rawSalePrice) ? rawSalePrice : 0;
  const hasDiscount = sale > 0 && regular > 0 && sale < regular;
  const current = hasDiscount ? sale : regular;
  const priceLabel = regular > 0 ? formatArs(current) : 'A consultar';
  const previousPriceLabel = hasDiscount ? formatArs(regular) : null;
  const discountPercent = hasDiscount ? Math.round((1 - sale / regular) * 100) : 0;

  return {
    currentPriceValue: regular > 0 ? current : Number.MAX_SAFE_INTEGER,
    priceLabel,
    previousPriceLabel,
    discountLabel: hasDiscount && discountPercent > 0 ? `-${discountPercent}%` : null,
    priceAriaLabel: hasDiscount && previousPriceLabel
      ? `Precio actual ${priceLabel}, antes ${previousPriceLabel}`
      : `Precio ${priceLabel}`,
  };
}

function fixImageUrl(url: string): string {
  if (url.includes('curso-reparacion-de-celulares.jpg')) {
    return 'assets/img/cursos/academy/curso-reparacion-de-celulares.jpg';
  }
  return url;
}

function isCatalogVisible(course: Course): boolean {
  const title = collapseWhitespace(course.title);
  const slug = collapseWhitespace(course.slug);
  return Boolean(title && slug && course.is_active === true);
}

function buildBadges(
  levelLabel: string,
  isFeatured: boolean,
  isNew: boolean,
): CourseBadge[] {
  const badges: CourseBadge[] = [{ kind: 'level', label: levelLabel, icon: null }];
  if (isFeatured) {
    badges.push({ kind: 'featured', label: 'Destacado', icon: 'fa-fire' });
  } else if (isNew) {
    badges.push({ kind: 'new', label: 'Nuevo', icon: 'fa-bolt' });
  }
  return badges;
}

/* --------------------------------------------------------------------------
   Ordenamiento
   -------------------------------------------------------------------------- */

function comparePopular(a: CatalogCourse, b: CatalogCourse): number {
  return (
    b.sortRank - a.sortRank ||
    a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
  );
}

function compareNextStart(a: CatalogCourse, b: CatalogCourse): number {
  const aTime = parseTimestamp(a.startDate);
  const bTime = parseTimestamp(b.startDate);
  if (aTime > 0 && bTime > 0 && aTime !== bTime) return aTime - bTime;
  if (aTime > 0 && bTime === 0) return -1;
  if (aTime === 0 && bTime > 0) return 1;
  return comparePopular(a, b);
}

export function sortCatalogCourses(
  courses: readonly CatalogCourse[],
  sort: CatalogSortId,
): CatalogCourse[] {
  const copy = [...courses];
  switch (sort) {
    case 'price-asc':
      return copy.sort(
        (a, b) => a.currentPriceValue - b.currentPriceValue || comparePopular(a, b),
      );
    case 'price-desc':
      return copy.sort(
        (a, b) => b.currentPriceValue - a.currentPriceValue || comparePopular(a, b),
      );
    case 'next-start':
      return copy.sort(compareNextStart);
    case 'alpha':
      return copy.sort((a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }));
    case 'popular':
    default:
      return copy.sort(comparePopular);
  }
}

/* --------------------------------------------------------------------------
   Construcción del catálogo
   -------------------------------------------------------------------------- */

export function buildCatalogCourses(courses: readonly Course[] | null | undefined): CatalogCourse[] {
  if (!courses || courses.length === 0) return [];

  const eligible = courses.filter(isCatalogVisible);
  const newestCreatedTime = eligible.reduce((newest, course) => {
    const time = parseTimestamp(course.created_at);
    return time > newest ? time : newest;
  }, 0);
  const newCutoff = newestCreatedTime > 0 ? newestCreatedTime - NEW_COURSE_WINDOW_MS : 0;

  return eligible
    .map((course) => mapCourse(course, newCutoff))
    .sort(comparePopular);
}

function mapCourse(course: Course, newCutoff: number): CatalogCourse {
  const detailSlug = typeof course.slug === 'string' ? course.slug : '';
  const key = detailSlug.trim();
  const rawTitle = typeof course.title === 'string' ? course.title : '';
  const title = cleanTitle(rawTitle) || 'Capacitación Arecofix Academy';
  const summary = cleanSummary(course, title);
  const categoryId = resolveCategory(title, key, summary);
  const categoryLabel = getCategoryLabel(categoryId);
  const level = normalizeLevel(course.level);
  const levelLabel = getLevelLabel(level);
  const modality = resolveModality(course.schedule || '', `${course.description || ''} ${course.short_description || ''}`);
  const modalityLabel = getModalityLabel(modality);
  const duration = normalizeDuration(course.duration);
  const scheduleLabel = normalizeSchedule(course.schedule);
  const start = parseStartDate(course.start_date);
  const pricing = buildPricing(Number(course.price) || 0, course.sale_price);
  const rawImage = collapseWhitespace(course.image_url);
  const imageUrl = rawImage ? fixImageUrl(rawImage) : null;
  const createdTime = parseTimestamp(course.created_at);
  const isFeatured = course.is_featured === true;
  const isNew = createdTime > 0 && newCutoff > 0 && createdTime >= newCutoff;
  const badges = buildBadges(levelLabel, isFeatured, isNew);
  const hasReviewSummary = REVIEW_SUMMARY_TITLE.test(stripDiacritics(title));
  const socialProof: CatalogSocialProof | null = hasReviewSummary
    ? {
      ratingLabel: ACADEMY_REVIEW_SUMMARY.ratingLabel,
      reviewsLabel: ACADEMY_REVIEW_SUMMARY.reviewsLabel,
      caption: ACADEMY_REVIEW_SUMMARY.caption,
      ariaLabel: ACADEMY_REVIEW_SUMMARY.detail,
    }
    : null;
  // Featured courses first, then newest created; no hardcoded slug priorities.
  const sortRank = (isFeatured ? 1 : 0) * 1_000_000_000_000_000 + createdTime;
  const searchText = normalizeSearchQuery(
    [
      title,
      summary,
      categoryLabel,
      levelLabel,
      modalityLabel,
      duration.label,
      scheduleLabel,
      start?.label ?? '',
      key,
    ].join(' '),
  );

  return {
    id: course.id,
    detailSlug,
    title,
    summary,
    categoryId,
    categoryLabel,
    level,
    levelLabel,
    modality,
    modalityLabel,
    durationLabel: duration.label,
    durationBucket: duration.bucket,
    scheduleLabel,
    nextStartLabel: start?.label ?? null,
    startDate: start?.iso ?? null,
    currentPriceValue: pricing.currentPriceValue,
    priceLabel: pricing.priceLabel,
    previousPriceLabel: pricing.previousPriceLabel,
    discountLabel: pricing.discountLabel,
    priceAriaLabel: pricing.priceAriaLabel,
    imageUrl,
    imageAlt: `Imagen del curso ${title}`,
    badges,
    socialProof,
    isFeatured,
    isNew,
    sortRank,
    searchText,
  };
}

/* --------------------------------------------------------------------------
   Filtros y facetas
   -------------------------------------------------------------------------- */

export type CatalogFilterKey =
  | 'search'
  | 'category'
  | 'modality'
  | 'level'
  | 'duration'
  | 'maxPrice';

export function courseMatchesFilters(
  course: CatalogCourse,
  filters: CatalogFilters,
  normalizedQuery: string,
  ignore?: CatalogFilterKey,
): boolean {
  if (ignore !== 'search' && normalizedQuery && !course.searchText.includes(normalizedQuery)) {
    return false;
  }
  if (ignore !== 'category' && filters.category !== 'all' && course.categoryId !== filters.category) {
    return false;
  }
  if (ignore !== 'modality' && filters.modality !== 'all' && course.modality !== filters.modality) {
    return false;
  }
  if (
    ignore !== 'level' &&
    filters.level !== 'all' &&
    course.level !== filters.level &&
    course.level !== 'all_levels'
  ) {
    return false;
  }
  if (
    ignore !== 'duration' &&
    filters.duration !== 'all' &&
    course.durationBucket !== filters.duration
  ) {
    return false;
  }
  if (
    ignore !== 'maxPrice' &&
    filters.maxPrice !== null &&
    course.currentPriceValue > filters.maxPrice
  ) {
    return false;
  }
  return true;
}

export function countActiveFilters(filters: CatalogFilters): number {
  let count = 0;
  if (filters.searchQuery.trim().length > 0) count += 1;
  if (filters.category !== 'all') count += 1;
  if (filters.modality !== 'all') count += 1;
  if (filters.level !== 'all') count += 1;
  if (filters.duration !== 'all') count += 1;
  if (filters.maxPrice !== null) count += 1;
  return count;
}

export function computePriceCeiling(courses: readonly CatalogCourse[]): number {
  const max = courses.reduce(
    (highest, course) =>
      course.currentPriceValue !== Number.MAX_SAFE_INTEGER && course.currentPriceValue > highest
        ? course.currentPriceValue
        : highest,
    0,
  );
  return Math.max(5000, Math.ceil(Math.max(max, 5000) / 5000) * 5000);
}

/* --------------------------------------------------------------------------
   Materiales y herramientas (solo productos con imagen real)
   -------------------------------------------------------------------------- */

function buildMaterialSummary(rawDescription: string | null | undefined): string | null {
  const text = collapseWhitespace(rawDescription);
  if (!text) return null;
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  return trimToLimit(firstSentence, 120);
}

export function mapCatalogMaterials(
  products: readonly MaterialSource[] | null | undefined,
): CatalogMaterial[] {
  if (!products || products.length === 0) return [];
  const materials: CatalogMaterial[] = [];
  for (const product of products) {
    const name = collapseWhitespace(product.name);
    const slug = collapseWhitespace(product.slug);
    const galleryFirst =
      Array.isArray(product.gallery_urls) && product.gallery_urls.length > 0
        ? product.gallery_urls[0] ?? ''
        : '';
    const imageUrl = collapseWhitespace(product.image_url) || collapseWhitespace(galleryFirst);
    if (!name || !slug || !imageUrl) continue;
    const priceNumber = Number(product.price);
    materials.push({
      id: product.id,
      slug,
      name,
      summary: buildMaterialSummary(product.description),
      priceLabel: Number.isFinite(priceNumber) && priceNumber > 0 ? formatArs(priceNumber) : 'Consultar',
      imageUrl,
      imageAlt: `Producto ${name} recomendado para taller`,
    });
  }
  return materials;
}
