import {
  Course,
  CourseLevel,
  CourseModule,
  CourseModuleContent,
} from '@app/features/courses/domain/entities/course.entity';

/* ==========================================================================
   COURSE DETAIL — ViewModel y mapeo puro (sin dependencias de Angular)
   Única fuente de verdad para todas las secciones de /academy/:slug.
   ========================================================================== */

export interface CourseFaq {
  question: string;
  answer: string;
}

export interface CourseValuePoint {
  icon: string;
  title: string;
  description: string;
}

export interface CourseOutcome {
  icon: string;
  title: string;
  description: string;
}

export interface AudienceItem {
  label: string | null;
  text: string;
}

export interface CourseSpec {
  key: 'level' | 'modality' | 'duration' | 'dedication' | 'workload';
  label: string;
  value: string;
  icon: string;
}

export interface CourseOfferViewModel {
  currentPriceLabel: string;
  previousPriceLabel: string | null;
  savingsLabel: string | null;
  hasDiscount: boolean;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  whatsappUrl: string;
  priceAriaLabel: string;
}

export interface SyllabusModule {
  id: string;
  numberLabel: string;
  title: string;
  description: string;
  topics: string[];
  practicalOutcome: string | null;
}

export interface GalleryItem {
  src: string;
  alt: string;
  caption: string;
}

export interface PressMention {
  title: string;
  source: string;
  url: string;
}

export interface InstructorProfile {
  name: string;
  role: string;
  bio: string;
  avatar: string;
  initials: string;
}

export interface CourseReview {
  id: string;
  name: string;
  initials: string;
  rating: number;
  date: string;
  comment: string;
}

export interface ReviewSubmission {
  text: string;
  rating: number;
}

export interface CourseComplementary {
  schedule: string;
  venue: string;
  requirements: string;
}

export interface CourseHeroViewModel {
  breadcrumbTitle: string;
  eyebrow: string;
  title: string;
  promise: string;
  backgroundImageUrl: string;
  shareTitle: string;
  shareText: string;
  proofLabel: string | null;
}

export interface CourseSpecsViewModel {
  heading: string;
  specs: CourseSpec[];
  valuePoints: CourseValuePoint[];
  summaryHeading: string;
  complementary: CourseComplementary;
}

export interface CourseFitViewModel {
  eyebrow: string;
  heading: string;
  aboutTitle: string;
  aboutParagraphs: string[];
  audienceTitle: string;
  audience: AudienceItem[];
  notForTitle: string;
  notFor: string[];
}

export interface SyllabusViewModel {
  eyebrow: string;
  heading: string;
  summaryLabel: string;
  modulesLabel: string;
  modules: SyllabusModule[];
  outcomesHeading: string;
  outcomesIntro: string;
  outcomes: CourseOutcome[];
}

export interface PressViewModel {
  eyebrow: string;
  items: PressMention[];
}

export interface CourseProofViewModel {
  eyebrow: string;
  heading: string;
  galleryTitle: string;
  gallery: GalleryItem[];
  press: PressViewModel;
  instructorEyebrow: string;
  instructorTitle: string;
  instructor: InstructorProfile;
  reviewsTitle: string;
  reviews: CourseReview[];
  reviewCount: number;
  averageRating: number;
  ratingLabel: string;
  reviewSummaryLabel: string;
  hasReviews: boolean;
}

export interface CourseContactViewModel {
  phoneDisplay: string;
  phoneHref: string;
  whatsappUrl: string;
}

export interface CourseFaqViewModel {
  eyebrow: string;
  heading: string;
  items: CourseFaq[];
}

export interface CourseClosingViewModel {
  eyebrow: string;
  heading: string;
  text: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  whatsappUrl: string;
}

export interface CourseDetailViewModel {
  courseId: string;
  slug: string;
  title: string;
  authorId: string | null;
  hero: CourseHeroViewModel;
  offer: CourseOfferViewModel;
  specs: CourseSpecsViewModel;
  fit: CourseFitViewModel;
  syllabus: SyllabusViewModel;
  proof: CourseProofViewModel;
  faq: CourseFaqViewModel;
  closing: CourseClosingViewModel;
  contact: CourseContactViewModel;
}

export interface BuildCourseDetailInput {
  course: Course;
  modules: CourseModule[];
  contentsByModule: Readonly<Record<string, CourseModuleContent[]>>;
  reviews: CourseReview[];
  whatsappNumber: string;
}

export const COURSE_PHONE_DISPLAY = '11 2596 0900';
export const COURSE_PHONE_HREF = 'tel:+5491125960900';
export const COURSE_VENUE = 'Jorge Newbery 69, Marcos Paz, Buenos Aires';
export const COURSE_ONLINE_VENUE = 'Campus online';
export const EZEQUIEL_PORTRAIT = 'assets/img/portfolio/ezequiel-enrico-areco.jpeg';

const INITIAL_REVIEWS: readonly CourseReview[] = [
  {
    id: 'review-juan-carlos',
    name: 'Juan Carlos',
    initials: 'JC',
    rating: 5,
    date: 'Hace 2 semanas',
    comment:
      'Excelente contenido y explicación del docente. Se nota la experiencia y te acompaña paso a paso en la práctica.',
  },
  {
    id: 'review-maria-gomez',
    name: 'María Gómez',
    initials: 'MG',
    rating: 5,
    date: 'Hace 1 mes',
    comment:
      'Lo más valioso fue lo claro y preciso de los conceptos. Lo recomiendo para dar tus primeros pasos en el rubro.',
  },
  {
    id: 'review-carlos-ruiz',
    name: 'Carlos Ruiz',
    initials: 'CR',
    rating: 4,
    date: 'Hace 2 meses',
    comment:
      'Muy buen nivel técnico. Pude aplicar lo que aprendí de inmediato. Excelente calidad.',
  },
];

export function getInitialCourseReviews(): CourseReview[] {
  return INITIAL_REVIEWS.map((review) => ({ ...review }));
}

/* --------------------------------------------------------------------------
   Helpers puros de formato y normalización de copy
   -------------------------------------------------------------------------- */

export function formatArs(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$ ${digits}`;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return 'EA';
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return (first + last).toUpperCase() || 'EA';
}

export function buildWhatsAppUrl(whatsappNumber: string, message: string): string {
  const digits = whatsappNumber.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function sanitizeCopy(text: string | null | undefined): string {
  if (!text) return '';
  let clean = text.replace(/\s+/g, ' ').trim();

  const corrections: Array<[RegExp, string]> = [
    [/\bmas\b/gi, 'más'],
    [/\bElectronica\b/g, 'Electrónica'],
    [/\belectronica\b/g, 'electrónica'],
    [/\bMicro Electrónica\b/gi, 'microelectrónica'],
    [/\bMicroelectronica\b/gi, 'Microelectrónica'],
    [/\bMicro Soldadura\b/gi, 'Microsoldadura'],
    [/\bElectr[oó]nica\b/g, 'Electrónica'],
    [/\breparacion\b/gi, 'reparación'],
    [/\bReparacion\b/g, 'Reparación'],
    [/\btecnico\b/gi, 'técnico'],
    [/\btecnica\b/gi, 'técnica'],
    [/\bTecnico\b/g, 'Técnico'],
    [/\bTecnica\b/g, 'Técnica'],
    [/\bbasico\b/gi, 'básico'],
    [/\bbasica\b/gi, 'básica'],
    [/\bpractica\b/gi, 'práctica'],
    [/\bpractico\b/gi, 'práctico'],
    [/\bdiagnostico\b/gi, 'diagnóstico'],
    [/\banalisis\b/gi, 'análisis'],
    [/\bcertificacion\b/gi, 'certificación'],
    [/\bcapacitacion\b/gi, 'capacitación'],
    [/\binformacion\b/gi, 'información'],
    [/\bformacion\b/gi, 'formación'],
    [/\bJovenes\b/g, 'Jóvenes'],
    [/\bjovenes\b/g, 'jóvenes'],
    [/\bEnvion\b/g, 'Envión'],
  ];

  for (const [pattern, replacement] of corrections) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

export function normalizeRioplatense(text: string): string {
  let clean = sanitizeCopy(text);
  const replacements: Array<[RegExp, string]> = [
    [/\bNo necesitas\b/g, 'No necesitás'],
    [/\bno necesitas\b/g, 'no necesitás'],
    [/\bNecesitas\b/g, 'Necesitás'],
    [/\bnecesitas\b/g, 'necesitás'],
    [/\bConvierte\b/g, 'Convertí'],
    [/\bconvierte\b/g, 'convertí'],
    [/\bpuedes\b/g, 'podés'],
    [/\bPuedes\b/g, 'Podés'],
    [/\btienes\b/g, 'tenés'],
    [/\bTienes\b/g, 'Tenés'],
    [/\bquieres\b/g, 'querés'],
    [/\bQuieres\b/g, 'Querés'],
    [/\bestudias\b/g, 'estudiás'],
    [/\bEstudias\b/g, 'Estudiás'],
    [/\baprendes\b/g, 'aprendés'],
    [/\bAprendes\b/g, 'Aprendés'],
    [/\bbuscas\b/g, 'buscás'],
    [/\bBuscas\b/g, 'Buscás'],
    [/\bpreferis\b/g, 'preferís'],
    [/\bPreferis\b/g, 'Preferís'],
    [/\basistes\b/g, 'asistís'],
    [/\bAsistes\b/g, 'Asistís'],
    [/\bte conectas\b/g, 'te conectás'],
    [/\bTe conectas\b/g, 'Te conectás'],
  ];
  for (const [pattern, replacement] of replacements) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

function normalizeLevel(level: CourseLevel | string): CourseLevel {
  if (level === CourseLevel.BASIC || level === 'basic') return CourseLevel.BASIC;
  if (level === CourseLevel.INTERMEDIATE || level === 'intermediate') {
    return CourseLevel.INTERMEDIATE;
  }
  if (level === CourseLevel.ADVANCED || level === 'advanced') return CourseLevel.ADVANCED;
  if (level === CourseLevel.ALL_LEVELS || level === 'all') return CourseLevel.ALL_LEVELS;
  return CourseLevel.INTERMEDIATE;
}

function getLevelLabel(level: CourseLevel): string {
  switch (level) {
    case CourseLevel.BASIC:
      return 'Básico';
    case CourseLevel.INTERMEDIATE:
      return 'Intermedio';
    case CourseLevel.ADVANCED:
      return 'Avanzado';
    case CourseLevel.ALL_LEVELS:
      return 'Todos los niveles';
  }
}

function getModalityLabel(course: Course): string {
  const schedule = (course.schedule || '').toLowerCase();
  const isOnlineOnly =
    (schedule.includes('online') || schedule.includes('virtual')) &&
    !schedule.includes('presencial') &&
    !schedule.includes('marcos paz');
  if (isOnlineOnly) return 'Online en vivo + campus virtual';
  return 'Presencial en Marcos Paz + campus online';
}

function normalizeDuration(duration: string): string {
  const clean = sanitizeCopy(duration).toLowerCase();
  if (!clean) return 'A confirmar';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function normalizeDedication(hoursPerWeek: string | undefined): string {
  const clean = sanitizeCopy(hoursPerWeek);
  if (!clean) return 'A confirmar';
  if (/semana/i.test(clean)) return clean;
  return `${clean} por semana`;
}

function getTotalHours(course: Course): number {
  const content = Number(course.hours_content) || 0;
  const practice = Number(course.hours_practice) || 0;
  return Math.max(content, practice);
}

function getRequirements(level: CourseLevel): string {
  switch (level) {
    case CourseLevel.BASIC:
      return 'No necesitás conocimientos previos. Solo ganas de aprender y constancia para practicar.';
    case CourseLevel.INTERMEDIATE:
      return 'Manejá herramientas básicas y conceptos de electrónica. Si venís de otra formación, escribinos y te orientamos.';
    case CourseLevel.ADVANCED:
      return 'Contá con experiencia previa en reparación o electrónica. La cursada exige una base técnica.';
    case CourseLevel.ALL_LEVELS:
      return 'No necesitás conocimientos previos: los contenidos se adaptan a distintos puntos de partida.';
  }
}

function normalizeSchedule(schedule: string): string {
  const clean = normalizeRioplatense(schedule);
  if (!clean) return 'A confirmar';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/* --------------------------------------------------------------------------
   Oferta única (un solo bloque de inversión en toda la página)
   -------------------------------------------------------------------------- */

function buildOffer(course: Course, whatsappNumber: string): CourseOfferViewModel {
  const regularPrice = Number(course.price) || 0;
  const salePrice = Number(course.sale_price) || 0;
  const hasDiscount = salePrice > 0 && regularPrice > 0 && salePrice < regularPrice;
  const currentPrice = hasDiscount ? salePrice : regularPrice;
  const savingAmount = hasDiscount ? regularPrice - salePrice : 0;
  const savingPercent =
    hasDiscount && regularPrice > 0 ? Math.round((savingAmount / regularPrice) * 100) : 0;

  const message = `Hola, quiero consultar por el curso "${sanitizeCopy(course.title)}".`;

  return {
    currentPriceLabel: formatArs(currentPrice),
    previousPriceLabel: hasDiscount ? formatArs(regularPrice) : null,
    savingsLabel:
      hasDiscount && savingAmount > 0
        ? `${formatArs(savingAmount)} (${savingPercent}% de descuento)`
        : null,
    hasDiscount,
    primaryCtaLabel: 'Quiero inscribirme',
    secondaryCtaLabel: 'Consultar por WhatsApp',
    whatsappUrl: buildWhatsAppUrl(whatsappNumber, message),
    priceAriaLabel: hasDiscount
      ? `Precio actual ${formatArs(currentPrice)}, antes ${formatArs(regularPrice)}`
      : `Precio ${formatArs(currentPrice)}`,
  };
}

/* --------------------------------------------------------------------------
   Fit: para quién es / para quién no + "Acerca de este curso"
   -------------------------------------------------------------------------- */

function normalizeAudienceText(raw: string): string {
  return normalizeRioplatense(raw)
    .replace(/^Personas que buscan\b/i, 'Buscás')
    .replace(/^Personas que desean\b/i, 'Querés')
    .replace(/^Que desean\b/i, 'Querés')
    .replace(/^Que buscan\b/i, 'Buscás')
    .replace(/\bsu propio taller\b/gi, 'tu propio taller')
    .replace(/\bsus propios equipos\b/gi, 'tus propios equipos')
    .replace(/\bsus conocimientos\b/gi, 'tus conocimientos')
    .replace(/\bse buscan\b/gi, 'buscás');
}

function parseAudienceItem(raw: string): AudienceItem {
  const clean = raw.trim();
  const colonIndex = clean.indexOf(':');
  if (colonIndex <= 0) {
    return { label: null, text: normalizeAudienceText(clean) };
  }
  const label = sanitizeCopy(clean.slice(0, colonIndex));
  const text = normalizeAudienceText(clean.slice(colonIndex + 1));
  return { label: label || null, text };
}

function isExcludedForLevel(item: AudienceItem, level: CourseLevel): boolean {
  if (level !== CourseLevel.INTERMEDIATE && level !== CourseLevel.ADVANCED) return false;
  const combined = `${item.label ?? ''} ${item.text}`.toLowerCase();
  return /principiante|sin conocimientos|desde cero|absoluto/.test(combined);
}

function buildFallbackAudience(level: CourseLevel): AudienceItem[] {
  if (level === CourseLevel.BASIC) {
    return [
      {
        label: 'Principiantes',
        text: 'Querés aprender un oficio desde las bases y no tenés experiencia previa.',
      },
      {
        label: 'Emprendedores',
        text: 'Buscás abrir tu propio taller o sumar ingresos con un servicio con demanda.',
      },
      {
        label: 'Aficionados a la tecnología',
        text: 'Querés reparar tus propios equipos y los de tus conocidos con criterio técnico.',
      },
    ];
  }
  if (level === CourseLevel.ADVANCED) {
    return [
      {
        label: 'Técnicos con experiencia',
        text: 'Ya reparás equipos y querés dominar fallas complejas y microsoldadura.',
      },
      {
        label: 'Dueños de servicio técnico',
        text: 'Buscás elevar la calidad técnica de tu taller y resolver casos que hoy derivás.',
      },
      {
        label: 'Emprendedores del rubro',
        text: 'Querés sumar servicios especializados para ampliar tu oferta y tus ingresos.',
      },
    ];
  }
  return [
    {
      label: 'Emprendedores',
      text: 'Buscás abrir tu propio taller o generar ingresos extra trabajando desde casa.',
    },
    {
      label: 'Aficionados a la tecnología',
      text: 'Querés aprender a reparar tus propios equipos y los de tus conocidos.',
    },
    {
      label: 'Técnicos empíricos',
      text: 'Buscás profesionalizar tus conocimientos, sumar nuevas técnicas y certificar lo que sabés.',
    },
  ];
}

function buildAudience(course: Course, level: CourseLevel): AudienceItem[] {
  const rawList = Array.isArray(course.audience_list)
    ? course.audience_list.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    )
    : [];
  const items = rawList
    .map(parseAudienceItem)
    .filter((item) => item.text.length > 0 && !isExcludedForLevel(item, level));
  return items.length > 0 ? items : buildFallbackAudience(level);
}

function isPhoneOrTabletCourse(course: Course): boolean {
  const haystack = sanitizeCopy(`${course.title} ${course.slug} ${course.description}`).toLowerCase();
  return /celular|tablet|smartphone|microsoldadura|m[oó]vil/.test(haystack);
}

function buildAboutParagraphs(course: Course, level: CourseLevel): string[] {
  const cleanTitle = sanitizeCopy(course.title);
  if (isPhoneOrTabletCourse(course)) {
    return [
      'El servicio técnico de celulares y tablets sostiene una demanda constante: equipos que fallan, se mojan o quedan obsoletos necesitan diagnóstico y reparación especializada. Por eso el oficio combina criterio técnico, método de trabajo y trato claro con el cliente, tres pilares que se entrenan en cada clase.',
      'Al finalizar, vas a poder presupuestar, reparar y explicar cada intervención con fundamentos. La salida laboral es concreta: integrarte a un servicio técnico, trabajar por cuenta propia o abrir tu propio taller.',
    ];
  }

  const normalizedDescription = normalizeRioplatense(course.description)
    .replace(/\bdesde cero\b/gi, 'desde tus primeros pasos')
    .replace(/\bConvierte\b/g, 'Convertí');
  const sentences = normalizedDescription
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);

  const firstParagraph =
    sentences.slice(0, 2).join(' ') ||
    `${cleanTitle} propone un recorrido formativo con bases técnicas claras y aplicación inmediata.`;
  const levelSentence =
    level === CourseLevel.INTERMEDIATE
      ? 'El nivel intermedio te permite ordenar conocimientos previos y avanzar hacia casos de mayor complejidad.'
      : level === CourseLevel.ADVANCED
        ? 'El nivel avanzado profundiza en casos complejos y exige una base técnica previa.'
        : 'El recorrido se adapta a distintos puntos de partida y prioriza la aplicación práctica.';
  return [firstParagraph, `${levelSentence} Al terminar, vas a contar con criterios de trabajo para desempeñarte en un servicio técnico o desarrollar tu propio emprendimiento.`];
}

/* --------------------------------------------------------------------------
   Temario: módulos reales de DB si tienen profundidad; si no, curaduría
   -------------------------------------------------------------------------- */

function buildPhoneSyllabus(): SyllabusModule[] {
  return [
    {
      id: 'curated-phone-01',
      numberLabel: '01',
      title: 'Fundamentos de electrónica y herramientas',
      description: 'La base para entender qué medís y por qué antes de tocar un equipo.',
      topics: [
        'Tensión, corriente, resistencia y continuidad',
        'Uso del multímetro y lectura de componentes',
        'Soldadura básica, estaño, flux y herramientas de banco',
        'Cuidado del puesto de trabajo y elementos de protección',
      ],
      practicalOutcome: 'Medir un circuito y reconocer componentes con multímetro en mano.',
    },
    {
      id: 'curated-phone-02',
      numberLabel: '02',
      title: 'Diagnóstico y desarme seguro',
      description: 'Un método ordenado para detectar la falla antes de reemplazar piezas.',
      topics: [
        'Recepción del equipo, ficha de ingreso y revisión visual',
        'Consumo de corriente y síntomas frecuentes',
        'Desarme sin dañar flex, carcasas ni conectores',
        'Lectura de esquemáticos y puntos de prueba',
      ],
      practicalOutcome: 'Elaborar un diagnóstico previo y justificar la reparación antes de intervenir.',
    },
    {
      id: 'curated-phone-03',
      numberLabel: '03',
      title: 'Reparaciones de hardware frecuentes',
      description: 'Las fallas que más llegan al taller, resueltas paso a paso.',
      topics: [
        'Cambio de pantallas, baterías y módulos de cámara',
        'Puerto de carga, flex de botones y altavoces',
        'Limpieza de corrosión y reparación de conectores',
        'Pruebas de funcionamiento y control de calidad',
      ],
      practicalOutcome: 'Resolver reemplazos modulares y dejar el equipo probado antes de entregarlo.',
    },
    {
      id: 'curated-phone-04',
      numberLabel: '04',
      title: 'Microsoldadura aplicada',
      description: 'La especialidad que permite recuperar placas que otros dan por perdidas.',
      topics: [
        'Estación de aire caliente, cautín y precalentamiento',
        'Puentes, pistas cortadas y pads levantados',
        'Reemplazo de integrados y componentes SMD',
        'Introducción a la lectura de fallas en placa',
      ],
      practicalOutcome: 'Recuperar pistas y reemplazar componentes de montaje superficial con técnica controlada.',
    },
    {
      id: 'curated-phone-05',
      numberLabel: '05',
      title: 'Software, respaldo y puesta a punto',
      description: 'El equipo también se repara por software y se entrega configurado.',
      topics: [
        'Respaldo y transferencia segura de datos',
        'Actualización y recuperación de firmware',
        'Configuración posterior a la reparación',
        'Pruebas finales de red, cámara, audio y carga',
      ],
      practicalOutcome: 'Entregar un equipo estable, actualizado y con los datos del cliente resguardados.',
    },
    {
      id: 'curated-phone-06',
      numberLabel: '06',
      title: 'Del taller al cliente: salida laboral',
      description: 'Cómo convertir la capacidad técnica en un servicio rentable.',
      topics: [
        'Presupuesto: repuestos, tiempo y mano de obra',
        'Ficha de servicio y comunicación clara con el cliente',
        'Organización del taller y compra de insumos',
        'Primeros clientes y trabajo junto a un servicio técnico',
      ],
      practicalOutcome: 'Armar tu lista de precios y presentar un presupuesto profesional.',
    },
  ];
}

function buildGenericSyllabus(): SyllabusModule[] {
  return [
    {
      id: 'curated-generic-01',
      numberLabel: '01',
      title: 'Fundamentos y herramientas del oficio',
      description: 'El punto de partida para trabajar con criterio y seguridad.',
      topics: [
        'Conceptos esenciales de la especialidad',
        'Herramientas, materiales y cuidado del puesto de trabajo',
        'Mediciones y verificaciones básicas',
      ],
      practicalOutcome: 'Preparar el puesto de trabajo y resolver las primeras prácticas guiadas.',
    },
    {
      id: 'curated-generic-02',
      numberLabel: '02',
      title: 'Diagnóstico y método de trabajo',
      description: 'Cómo detectar problemas y decidir la intervención correcta.',
      topics: [
        'Relevamiento de síntomas y registro del caso',
        'Pruebas ordenadas para aislar la falla',
        'Criterios para reparar, derivar o recomendar un reemplazo',
      ],
      practicalOutcome: 'Diagnosticar un caso real y fundamentar la solución propuesta.',
    },
    {
      id: 'curated-generic-03',
      numberLabel: '03',
      title: 'Práctica aplicada sobre casos reales',
      description: 'Las situaciones más frecuentes del rubro, resueltas en el taller.',
      topics: [
        'Intervenciones habituales y buenas prácticas',
        'Control de calidad y pruebas posteriores',
        'Documentación de cada trabajo realizado',
      ],
      practicalOutcome: 'Completar una intervención de punta a punta con control de calidad.',
    },
    {
      id: 'curated-generic-04',
      numberLabel: '04',
      title: 'Salida laboral y gestión de clientes',
      description: 'Cómo llevar tu conocimiento al mercado de forma profesional.',
      topics: [
        'Presupuesto de materiales, tiempo y mano de obra',
        'Comunicación con el cliente y seguimiento del servicio',
        'Organización del emprendimiento y primeras oportunidades laborales',
      ],
      practicalOutcome: 'Armar una propuesta de servicio y un presupuesto listo para presentar.',
    },
  ];
}

function buildDbSyllabus(
  modules: CourseModule[],
  contentsByModule: Readonly<Record<string, CourseModuleContent[]>>,
): SyllabusModule[] {
  return modules
    .filter((module) => sanitizeCopy(module.title).length > 0)
    .map((module, index) => {
      const description = sanitizeCopy(module.description);
      const contents = contentsByModule[module.id] ?? [];
      const contentTitles = contents
        .map((content) => sanitizeCopy(content.title))
        .filter((title) => title.length > 0);
      const descriptionTopics = description
        .split(/\n|[•·;]/)
        .map((part) => sanitizeCopy(part))
        .filter((part) => part.length > 0 && part !== description);
      const topics = (contentTitles.length > 0 ? contentTitles : descriptionTopics).slice(0, 8);
      return {
        id: module.id,
        numberLabel: String(index + 1).padStart(2, '0'),
        title: sanitizeCopy(module.title),
        description: contentTitles.length > 0 ? description : '',
        topics,
        practicalOutcome: null,
      };
    });
}

export function buildSyllabus(
  course: Course,
  modules: CourseModule[],
  contentsByModule: Readonly<Record<string, CourseModuleContent[]>>,
): SyllabusViewModel {
  const validModules = modules.filter((module) => sanitizeCopy(module.title).length > 0);
  const totalContents = validModules.reduce(
    (total, module) => total + (contentsByModule[module.id]?.length ?? 0),
    0,
  );
  const hasDatabaseDepth =
    validModules.length >= 2 || (validModules.length === 1 && totalContents >= 3);

  const phoneCourse = isPhoneOrTabletCourse(course);
  const syllabusModules = hasDatabaseDepth
    ? buildDbSyllabus(validModules, contentsByModule)
    : phoneCourse
      ? buildPhoneSyllabus()
      : buildGenericSyllabus();

  const totalHours = getTotalHours(course);
  const classesCount = Number(course.classes_count) || 0;
  const summaryParts: string[] = [];
  if (classesCount > 0) summaryParts.push(`${classesCount} clases`);
  if (totalHours > 0) summaryParts.push(`${totalHours} h totales`);
  const summaryLabel = summaryParts.length > 0 ? summaryParts.join(' · ') : 'Cursada completa';
  const modulesLabel = `${syllabusModules.length} ${syllabusModules.length === 1 ? 'módulo' : 'módulos'}`;
  const cleanTitle = sanitizeCopy(course.title);
  const heading = /^carrera completa/i.test(cleanTitle)
    ? 'Temario de la Carrera Completa'
    : phoneCourse
      ? 'Temario de reparación de celulares y tablets'
      : 'Temario del curso';

  const outcomes: CourseOutcome[] = phoneCourse
    ? [
      {
        icon: 'fa-screwdriver-wrench',
        title: 'Técnico/a de servicio',
        description: 'Diagnosticar y reparar equipos dentro de un servicio técnico o casa de venta.',
      },
      {
        icon: 'fa-store',
        title: 'Taller propio',
        description: 'Atender tus propios clientes y presupuestar cada reparación con criterio.',
      },
      {
        icon: 'fa-microchip',
        title: 'Especialista en microsoldadura',
        description: 'Resolver fallas de placa que requieren herramientas y técnica avanzada.',
      },
    ]
    : [
      {
        icon: 'fa-briefcase',
        title: 'Trabajo técnico',
        description: 'Integrarte a un equipo de servicio técnico o a un emprendimiento del rubro.',
      },
      {
        icon: 'fa-store',
        title: 'Emprendimiento propio',
        description: 'Ofrecer tus servicios de forma independiente y gestionar tus propios clientes.',
      },
      {
        icon: 'fa-file-invoice-dollar',
        title: 'Gestión de presupuestos',
        description: 'Cotizar materiales, tiempo y mano de obra con criterio profesional.',
      },
    ];

  return {
    eyebrow: 'Qué vas a aprender',
    heading,
    summaryLabel,
    modulesLabel,
    modules: syllabusModules,
    outcomesHeading: 'Salida laboral',
    outcomesIntro: 'Al terminar, vas a estar preparado/a para desempeñarte en:',
    outcomes,
  };
}

/* --------------------------------------------------------------------------
   Prueba real: galería curada, menciones, docente y reseñas derivadas
   -------------------------------------------------------------------------- */

function buildGallery(course: Course): GalleryItem[] {
  if (isPhoneOrTabletCourse(course)) {
    return [
      {
        src: 'assets/img/cursos/medicion.webp',
        alt: 'Estudiante realizando mediciones con multímetro en un banco de trabajo',
        caption: 'Mediciones en banco de trabajo',
      },
      {
        src: 'assets/img/cursos/academy/curso_de_reparacion-de-celulares.jpeg',
        alt: 'Práctica de reparación de celulares con microscopio en el taller',
        caption: 'Diagnóstico con microscopio',
      },
      {
        src: 'assets/img/cursos/academy/capacitaciones.jpeg',
        alt: 'Grupo de estudiantes durante una capacitación presencial de Arecofix Academy',
        caption: 'Clases en grupo reducido',
      },
      {
        src: 'assets/img/cursos/curso-reparacion-de-celulares.webp',
        alt: 'egresados del curso de reparación de celulares en el taller de Marcos Paz',
        caption: 'Del taller al primer trabajo',
      },
    ];
  }

  return [
    {
      src: 'assets/img/cursos/laboratorio.webp',
      alt: 'Laboratorio de Arecofix Academy equipado para prácticas técnicas',
      caption: 'Taller equipado',
    },
    {
      src: 'assets/img/cursos/clase.webp',
      alt: 'Estudiantes trabajando en una práctica guiada en el aula taller',
      caption: 'Práctica guiada',
    },
    {
      src: 'assets/img/cursos/academy/capacitaciones.jpeg',
      alt: 'Grupo de estudiantes durante una capacitación presencial de Arecofix Academy',
      caption: 'Clases en grupo reducido',
    },
    {
      src: 'assets/img/cursos/medicion.webp',
      alt: 'Medición de componentes electrónicos sobre un banco de trabajo',
      caption: 'Mediciones en banco',
    },
  ];
}

function buildPress(): PressMention[] {
  return [
    {
      title: 'Jóvenes del programa Envión finalizaron el curso',
      source: 'Municipio de Marcos Paz',
      url: 'https://www.marcospaz-gob-ar.marcospaz.net/noticias/item/8551-j%C3%B3venes-del-programa-envi%C3%B3n-finalizaron-el-curso-de-reparaci%C3%B3n-de-celulares.html',
    },
    {
      title: 'Alumnos de Envión se capacitan en reparación',
      source: 'A1 Noticias',
      url: 'https://a1noticias.com.ar/nota/9798/marcos-paz-jovenes-del-programa-envion-finalizaron-el-curso-de-reparacion-de-celulares',
    },
  ];
}

function buildInstructor(course: Course): InstructorProfile {
  const rawName = sanitizeCopy(course.instructor_name) || 'Equipo docente de Arecofix Academy';
  const isEzequiel = /ezequiel.*areco/i.test(rawName);
  const name = isEzequiel ? 'Ezequiel Enrico Areco' : rawName;
  const rawRole = sanitizeCopy(course.instructor_role) || 'Docente y especialista técnico';
  const role = isEzequiel && /microsoldadura|micro soldadura/i.test(rawRole)
    ? 'Técnico en Microsoldadura'
    : rawRole;

  let bio = normalizeRioplatense(course.instructor_bio || '');
  if (bio && !/[.!?]$/.test(bio)) bio += '.';
  if (!bio) {
    bio = isEzequiel
      ? 'Técnico en microsoldadura y docente de Arecofix Academy, con experiencia en diagnóstico y reparación de celulares y tablets.'
      : 'Profesional con experiencia en la materia y acompañamiento práctico en taller.';
  }

  const avatar = isEzequiel
    ? EZEQUIEL_PORTRAIT
    : sanitizeCopy(course.instructor_avatar) || '';

  return { name, role, bio, avatar, initials: getInitials(name) };
}

function buildProof(course: Course, reviews: CourseReview[]): CourseProofViewModel {
  const safeReviews = reviews
    .filter((review) => review.comment.trim().length > 0)
    .map((review) => ({ ...review, initials: review.initials || getInitials(review.name) }));
  const reviewCount = safeReviews.length;
  const averageRating =
    reviewCount > 0
      ? safeReviews.reduce((total, review) => total + review.rating, 0) / reviewCount
      : 0;
  const ratingLabel = reviewCount > 0 ? averageRating.toFixed(1).replace('.', ',') : '';
  const opinionWord = reviewCount === 1 ? 'opinión' : 'opiniones';
  const reviewSummaryLabel =
    reviewCount > 0 ? `${ratingLabel} de 5 · ${reviewCount} ${opinionWord}` : '';

  return {
    eyebrow: 'Prueba real',
    heading: 'Así se aprende en Arecofix Academy',
    galleryTitle: 'Práctica y taller real',
    gallery: buildGallery(course),
    press: {
      eyebrow: 'En los medios',
      items: buildPress(),
    },
    instructorEyebrow: 'Tu docente',
    instructorTitle: 'Quién te acompaña',
    instructor: buildInstructor(course),
    reviewsTitle: 'Lo que dicen quienes ya pasaron por el aula',
    reviews: safeReviews,
    reviewCount,
    averageRating,
    ratingLabel,
    reviewSummaryLabel,
    hasReviews: reviewCount > 0,
  };
}

/* --------------------------------------------------------------------------
   Ficha, fit, FAQ y cierre
   -------------------------------------------------------------------------- */

function buildSpecs(course: Course, level: CourseLevel): CourseSpecsViewModel {
  const totalHours = getTotalHours(course);
  const specs: CourseSpec[] = [
    {
      key: 'level',
      label: 'Nivel',
      value: getLevelLabel(level),
      icon: 'fa-layer-group',
    },
    {
      key: 'modality',
      label: 'Modalidad',
      value: getModalityLabel(course),
      icon: 'fa-chalkboard-user',
    },
    {
      key: 'duration',
      label: 'Duración',
      value: normalizeDuration(course.duration),
      icon: 'fa-calendar-days',
    },
    {
      key: 'dedication',
      label: 'Dedicación',
      value: normalizeDedication(course.hours_per_week),
      icon: 'fa-clock',
    },
    {
      key: 'workload',
      label: 'Carga horaria',
      value: totalHours > 0 ? `${totalHours} h totales` : 'A confirmar',
      icon: 'fa-hourglass-half',
    },
  ];

  const valuePoints: CourseValuePoint[] = [
    {
      icon: 'fa-screwdriver-wrench',
      title: 'Práctica real en banco',
      description: 'Medís, diagnosticás y reparás con instrumental de taller desde el primer encuentro.',
    },
    {
      icon: 'fa-certificate',
      title: 'Certificado verificable',
      description: 'Al completar el cursado recibís un certificado digital con enlace de verificación.',
    },
    {
      icon: 'fa-people-group',
      title: 'Grupos reducidos',
      description: 'Cupos chicos y seguimiento docente para resolver dudas en el momento.',
    },
    {
      icon: 'fa-comments',
      title: 'Soporte por WhatsApp',
      description: 'Consultás dudas puntuales con el equipo docente entre clase y clase.',
    },
  ];

  return {
    heading: 'Ficha del curso',
    specs,
    valuePoints,
    summaryHeading: 'En resumen',
    complementary: {
      schedule: normalizeSchedule(course.schedule),
      venue: `${COURSE_VENUE} · ${COURSE_ONLINE_VENUE}`,
      requirements: getRequirements(level),
    },
  };
}

function buildFit(course: Course, level: CourseLevel): CourseFitViewModel {
  const notFor: string[] = [
    'Buscás una solución mágica sin dedicarle horas de práctica.',
    'No te interesa medir, probar ni documentar lo que hacés.',
    'Preferís formarte solo con videos sueltos, sin instancia guiada ni seguimiento.',
    'No podés asistir ni conectarte en los horarios informados.',
  ];

  return {
    eyebrow: 'Antes de inscribirte',
    heading: '¿Es para vos?',
    aboutTitle: 'Acerca de este curso',
    aboutParagraphs: buildAboutParagraphs(course, level),
    audienceTitle: 'Para quién es',
    audience: buildAudience(course, level),
    notForTitle: 'No es para vos si…',
    notFor,
  };
}

function buildFaqs(level: CourseLevel): CourseFaq[] {
  const levelAnswer =
    level === CourseLevel.BASIC
      ? 'No necesitás conocimientos previos: arrancamos desde las bases y vamos sumando práctica.'
      : level === CourseLevel.ADVANCED
        ? 'Se espera experiencia previa en reparación o electrónica. Si tenés dudas sobre tu punto de partida, escribinos antes de inscribirte.'
        : 'La cursada parte de una base de electrónica y manejo de herramientas. Si venís de otra formación o querés consultar tu punto de partida, escribinos antes de inscribirte.';

  return [
    {
      question: '¿Qué conocimientos previos necesito?',
      answer: levelAnswer,
    },
    {
      question: '¿Dónde y cómo se cursa?',
      answer:
        'La formación combina encuentros presenciales en nuestro taller de Marcos Paz con contenidos y recursos en el campus online. El día y el horario exacto figuran en la ficha del curso.',
    },
    {
      question: '¿Cómo es la práctica en el taller?',
      answer:
        'Cada encuentro combina explicación con trabajo en banco. Vas a medir, diagnosticar y reparar equipos con instrumental del taller, acompañado por el docente.',
    },
    {
      question: '¿Cómo me inscribo y cómo se paga?',
      answer:
        'Completá la pre-inscripción sin cargo desde esta página. Te escribimos por WhatsApp para confirmar tu vacante y coordinar el medio de pago. Desde la página no se realiza ningún cobro.',
    },
    {
      question: '¿Qué certificado recibo al terminar?',
      answer:
        'Al completar el cursado y las prácticas recibís un certificado digital con enlace de verificación, asociado a tu cuenta y con el detalle de los contenidos vistos.',
    },
  ];
}

/* --------------------------------------------------------------------------
   Builder principal
   -------------------------------------------------------------------------- */

export function buildCourseDetailViewModel(
  input: BuildCourseDetailInput,
): CourseDetailViewModel {
  const { course, whatsappNumber } = input;
  const level = normalizeLevel(course.level);
  const cleanTitle = sanitizeCopy(course.title);
  const cleanSlug = sanitizeCopy(course.slug);
  const offer = buildOffer(course, whatsappNumber);
  const proof = buildProof(course, input.reviews);
  const specs = buildSpecs(course, level);
  const syllabus = buildSyllabus(course, input.modules, input.contentsByModule);
  const phoneCourse = isPhoneOrTabletCourse(course);
  const heroPromise = phoneCourse
    ? 'Formate en reparación de celulares y tablets con un recorrido progresivo: de las mediciones básicas a la microsoldadura.'
    : `Formate en ${cleanTitle} con un recorrido práctico y acompañamiento docente.`;

  const hero: CourseHeroViewModel = {
    breadcrumbTitle: cleanTitle,
    eyebrow: 'Arecofix Academy · Formación técnica',
    title: cleanTitle,
    promise: heroPromise,
    backgroundImageUrl: course.image_url || '',
    shareTitle: cleanTitle,
    shareText: `Mirá este curso en Arecofix Academy: ${cleanTitle}`,
    proofLabel: proof.hasReviews ? proof.reviewSummaryLabel : null,
  };

  const contact: CourseContactViewModel = {
    phoneDisplay: COURSE_PHONE_DISPLAY,
    phoneHref: COURSE_PHONE_HREF,
    whatsappUrl: offer.whatsappUrl,
  };

  const closing: CourseClosingViewModel = {
    eyebrow: 'Tu próximo paso',
    heading: '¿Arrancamos con tu formación técnica?',
    text: 'Reservá tu lugar con la pre-inscripción sin cargo. Te contactamos para confirmar la vacante y coordinar el medio de pago.',
    primaryCtaLabel: 'Quiero inscribirme',
    secondaryCtaLabel: 'Consultar por WhatsApp',
    whatsappUrl: offer.whatsappUrl,
  };

  return {
    courseId: course.id,
    slug: cleanSlug,
    title: cleanTitle,
    authorId: course.author_id ?? null,
    hero,
    offer,
    specs,
    fit: buildFit(course, level),
    syllabus,
    proof,
    faq: {
      eyebrow: 'Preguntas frecuentes',
      heading: 'Lo que suelen consultarnos antes de inscribirse',
      items: buildFaqs(level),
    },
    closing,
    contact,
  };
}
