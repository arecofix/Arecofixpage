import { AsyncPipe, NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DomSanitizer, Meta, SafeResourceUrl, Title } from '@angular/platform-browser';
import { map, Observable, tap } from 'rxjs';

import { PreferencesService } from '../../shared/services/preferences.service';
import { CertificateGalleryComponent } from '../../shared/components/certificate-gallery/certificate-gallery.component';

interface AboutFact {
  readonly value: string;
  readonly label: string;
}

interface BusinessUnit {
  readonly id: 'service' | 'store' | 'academy' | 'tech';
  readonly number: string;
  readonly name: string;
  readonly descriptor: string;
  readonly description: string;
  readonly icon: string;
}

interface TechnologyArea {
  readonly id: 'software' | 'iot' | 'robotics';
  readonly number: string;
  readonly status: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly examples: readonly string[];
}

interface CareerMilestone {
  readonly period: string;
  readonly title: string;
  readonly description: string;
}

interface MethodStep {
  readonly number: string;
  readonly title: string;
  readonly description: string;
}

interface CompanyValue {
  readonly title: string;
  readonly description: string;
  readonly icon: string;
}

interface AboutFaq {
  readonly question: string;
  readonly answer: string;
}

interface AboutPageContent {
  readonly seoTitle: string;
  readonly seoDescription: string;

  readonly heroEyebrow: string;
  readonly heroTitle: string;
  readonly heroAccent: string;
  readonly heroIntro: string;
  readonly historyLink: string;
  readonly contactLink: string;
  readonly heroFacts: readonly AboutFact[];
  readonly manifestoLabel: string;
  readonly locationLabel: string;
  readonly orbitCaption: string;
  readonly heroAside: string;

  readonly historyIndex: string;
  readonly historyEyebrow: string;
  readonly historyTitle: string;
  readonly historyLead: string;
  readonly historyBody: string;
  readonly historyEvolution: string;
  readonly historyClosing: string;
  readonly videoTitle: string;
  readonly videoCaption: string;

  readonly ecosystemIndex: string;
  readonly ecosystemEyebrow: string;
  readonly ecosystemTitle: string;
  readonly ecosystemIntro: string;
  readonly units: readonly BusinessUnit[];
  readonly managementTitle: string;
  readonly managementText: string;
  readonly managementLabel: string;

  readonly techIndex: string;
  readonly techEyebrow: string;
  readonly techTitle: string;
  readonly techIntro: string;
  readonly techAreas: readonly TechnologyArea[];
  readonly techNote: string;

  readonly founderIndex: string;
  readonly founderEyebrow: string;
  readonly founderTitle: string;
  readonly founderRole: string;
  readonly founderImageAlt: string;
  readonly founderPortraitCaption: string;
  readonly founderBio: string;
  readonly founderPersonal: string;
  readonly profileLink: string;
  readonly careerEyebrow: string;
  readonly careerTitle: string;
  readonly careerIntro: string;
  readonly career: readonly CareerMilestone[];

  readonly methodIndex: string;
  readonly methodEyebrow: string;
  readonly methodTitle: string;
  readonly methodIntro: string;
  readonly methodSteps: readonly MethodStep[];

  readonly valuesIndex: string;
  readonly valuesEyebrow: string;
  readonly valuesTitle: string;
  readonly valuesIntro: string;
  readonly values: readonly CompanyValue[];

  readonly faqIndex: string;
  readonly faqEyebrow: string;
  readonly faqTitle: string;
  readonly faqIntro: string;
  readonly faqs: readonly AboutFaq[];

  readonly credentialsEyebrow: string;
  readonly credentialsIntro: string;
  readonly credentialsTitle: string;

  readonly ctaEyebrow: string;
  readonly ctaTitle: string;
  readonly ctaText: string;
  readonly ctaPrimary: string;
  readonly ctaSecondary: string;
}

@Component({
  selector: 'app-nosotros',
  standalone: true,
  imports: [AsyncPipe, NgOptimizedImage, RouterLink, CertificateGalleryComponent],
  templateUrl: './nosotros.html',
  styleUrls: ['./nosotros.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NosotrosComponent {
  private readonly preferencesService = inject(PreferencesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly founderName = 'Ezequiel Enrico Areco';
  readonly founderImage = 'assets/img/portfolio/ezequiel-enrico-areco.jpeg';

  // Portada personalizada
  readonly videoPoster = '/assets/img/cursos/profesor.webp';

  // Estado de reproducción
  videoStarted = false;

  // Video original de YouTube
  readonly youtubeUrl: SafeResourceUrl =
    this.sanitizer.bypassSecurityTrustResourceUrl(
      'https://www.youtube-nocookie.com/embed/l93eYkGMxsI?start=58&rel=0&autoplay=1&playsinline=1',
    );

  playVideo(): void {
    this.videoStarted = true;
  }
  expandedFaqIndex: number | null = null;

  private readonly content: Record<'es' | 'en', AboutPageContent> = {
    es: {
      seoTitle: 'Sobre Arecofix | Nuestra historia y forma de trabajar',
      seoDescription:
        'Conocé la historia de Arecofix, su evolución desde Marcos Paz y cómo se conectan Service, Store, Academy y Tech dentro de un mismo ecosistema tecnológico.',

      heroEyebrow: 'ARECOFIX / QUIÉNES SOMOS',
      heroTitle: 'Empezamos resolviendo problemas.',
      heroAccent: 'La historia siguió creciendo.',
      heroIntro:
        'Arecofix nació en 2020 como un emprendimiento personal de servicio técnico. Con el trabajo llegaron nuevas preguntas, nuevos conocimientos y otras formas de acercar la tecnología. Hoy, esa evolución reúne distintas actividades bajo una misma identidad.',
      historyLink: 'Conocer nuestra historia',
      contactLink: 'Hablar con nosotros',
      heroFacts: [
        { value: '2020', label: 'Año de inicio' },
        { value: '4', label: 'Unidades de negocio' },
        { value: 'Marcos Paz', label: 'Nuestra base' },
      ],
      manifestoLabel: 'UNA MISMA DIRECCIÓN',
      locationLabel: 'Marcos Paz, Buenos Aires',
      orbitCaption: 'personas · conocimiento · tecnología',
      heroAside:
        'No nació como un ecosistema diseñado de antemano. Fue tomando forma a medida que el trabajo mostraba nuevas necesidades y posibilidades.',

      historyIndex: '01',
      historyEyebrow: 'EL ORIGEN',
      historyTitle: 'Una historia que se fue construyendo en el trabajo.',
      historyLead:
        'Arecofix comenzó en 2020 como un emprendimiento personal orientado al servicio técnico. La idea era concreta: resolver problemas cotidianos de tecnología con atención cercana, criterio técnico y responsabilidad.',
      historyBody:
        'El trabajo diario fue mostrando que detrás de cada reparación también había otras necesidades: conseguir componentes y herramientas, aprender a hacer mejor las cosas, entender cómo funcionaban los sistemas y encontrar maneras de organizar mejor una operación.',
      historyEvolution:
        'Con el tiempo se sumaron la formación técnica, la comercialización de productos y el desarrollo de software. No fue un cambio repentino ni una colección de actividades sin relación: cada paso amplió el campo de trabajo y conectó conocimientos que antes parecían separados.',
      historyClosing:
        'Hoy esas actividades conviven en cuatro unidades con funciones propias y una dirección compartida. Arecofix sigue creciendo desde Marcos Paz, sin perder de vista el origen práctico que le dio forma: escuchar una necesidad y trabajar hasta encontrar una respuesta posible.',
      videoTitle: 'Video institucional de Arecofix',
      videoCaption: 'Un recorrido audiovisual por la identidad y el trabajo de Arecofix.',

      ecosystemIndex: '02',
      ecosystemEyebrow: 'CÓMO NOS ORGANIZAMOS',
      ecosystemTitle: 'Cuatro unidades, distintas maneras de estar cerca de la tecnología.',
      ecosystemIntro:
        'Cada unidad atiende una necesidad diferente. Juntas permiten acompañar a una persona o a una organización en distintas etapas: resolver, equiparse, aprender o desarrollar algo nuevo.',
      units: [
        {
          id: 'service',
          number: '01',
          name: 'Service',
          descriptor: 'Atención técnica y mantenimiento',
          description:
            'Es el punto de partida de Arecofix. Diagnóstico, reparación y mantenimiento con comunicación clara sobre el problema, las alternativas y el alcance del trabajo.',
          icon: 'fa-solid fa-screwdriver-wrench',
        },
        {
          id: 'store',
          number: '02',
          name: 'Store',
          descriptor: 'Productos, componentes y herramientas',
          description:
            'Acerca tecnología, accesorios, repuestos y herramientas para quienes necesitan equiparse, mantener sus dispositivos o llevar adelante sus propios trabajos.',
          icon: 'fa-solid fa-bag-shopping',
        },
        {
          id: 'academy',
          number: '',
          name: 'Academy',
          descriptor: 'Formación y conocimiento técnico',
          description:
            'Transforma la experiencia práctica en aprendizaje. Promueve la formación, el intercambio de conocimientos y el desarrollo de habilidades aplicables.',
          icon: 'fa-solid fa-graduation-cap',
        },
        {
          id: 'tech',
          number: '',
          name: 'Tech',
          descriptor: 'Desarrollo e ingeniería tecnológica',
          description:
            'Es el espacio desde el que Arecofix proyecta y desarrolla soluciones digitales y tecnológicas, conectando software, electrónica y automatización.',
          icon: 'fa-solid fa-microchip',
        },
      ],
      managementTitle: 'Arecofix Management',
      managementText:
        'No es una quinta unidad comercial. Es la estructura de dirección y gestión que coordina prioridades, procesos y criterios comunes para que las cuatro unidades trabajen como parte de una misma organización.',
      managementLabel: 'DIRECCIÓN · GESTIÓN · INTEGRACIÓN',

      techIndex: '03',
      techEyebrow: 'LA DIRECCIÓN DE TECH',
      techTitle: 'Del software al mundo físico.',
      techIntro:
        'La evolución tecnológica de Arecofix se ordena alrededor de tres áreas que se complementan. No son compartimentos aislados: comparten lógica, datos, electrónica y diseño de soluciones.',
      techAreas: [
        {
          id: 'software',
          number: '01',
          status: 'TRABAJO Y PROYECTOS PUBLICADOS',
          title: 'Desarrollo de software',
          description:
            'Aplicaciones, plataformas y sistemas que ayudan a organizar información, conectar procesos y resolver necesidades operativas.',
          icon: 'fa-solid fa-code',
          examples: ['Aplicaciones y sistemas web', 'APIs e integraciones', 'Herramientas de gestión y datos'],
        },
        {
          id: 'iot',
          number: '02',
          status: 'LÍNEA DE ESPECIALIZACIÓN',
          title: 'IoT y sistemas embebidos',
          description:
            'Dispositivos que perciben lo que sucede en el entorno, procesan información y se comunican con otros sistemas.',
          icon: 'fa-solid fa-microchip',
          examples: ['Sensores y microcontroladores', 'Telemetría y monitoreo', 'Dispositivos conectados'],
        },
        {
          id: 'robotics',
          number: '03',
          status: 'LÍNEA DE ESPECIALIZACIÓN',
          title: 'Robótica y automatización',
          description:
            'Tecnología que lleva la lógica digital al mundo físico para controlar equipos, asistir tareas y automatizar procesos.',
          icon: 'fa-solid fa-robot',
          examples: ['Control de equipos y mecanismos', 'Automatización de tareas', 'Integración de software y electrónica'],
        },
      ],
      techNote:
        'El desarrollo de software cuenta con trabajos y proyectos publicados. IoT, sistemas embebidos, robótica y automatización expresan la dirección de especialización y crecimiento que estamos construyendo. Preferimos explicar con claridad qué tiene recorrido demostrado y qué estamos desarrollando.',

      founderIndex: '04',
      founderEyebrow: 'QUIÉN ESTÁ DETRÁS',
      founderTitle: 'Una empresa también lleva la marca de su recorrido.',
      founderRole: 'FUNDADOR · DIRECCIÓN TECNOLÓGICA',
      founderImageAlt: 'Ezequiel Enrico Areco, fundador de Arecofix',
      founderPortraitCaption: 'Ezequiel Enrico Areco · Arecofix',
      founderBio:
        'Ezequiel Enrico Areco fundó Arecofix en 2020. Su recorrido profesional pasó por la operación de telecomunicaciones y el monitoreo CCTV en el ámbito municipal de emergencias, el soporte de sistemas y la administración de infraestructura en el Municipio de Marcos Paz, y luego por el desarrollo de software y la formación técnica.',
      founderPersonal:
        'Esa combinación influye en su manera de pensar la tecnología: entender primero el contexto, cuidar la operación y la información, y explicar las decisiones sin convertir lo complejo en algo innecesariamente difícil. Su trayectoria también incluye tareas de enseñanza en desarrollo de software y microelectrónica.',
      profileLink: 'Perfil y trayectoria',

      careerEyebrow: 'EXPERIENCIA QUE FORMÓ LA MIRADA',
      careerTitle: 'Distintos entornos, una misma curiosidad técnica.',
      careerIntro:
        'Además de la evolución de Arecofix, el recorrido profesional de su fundador fue sumando experiencia en operación, infraestructura, desarrollo y enseñanza.',
      career: [
        {
          period: '2019–2021',
          title: 'Telecomunicaciones y monitoreo',
          description:
            'Operación de comunicaciones y sistemas CCTV en un entorno municipal de emergencias.',
        },
        {
          period: '2020',
          title: 'Inicio de Arecofix',
          description:
            'Comienzo del emprendimiento personal orientado al servicio técnico y la resolución de problemas tecnológicos.',
        },
        {
          period: '2022–2023',
          title: 'Sistemas e infraestructura',
          description:
            'Trabajo técnico en sistemas, bases de datos, accesos y administración de infraestructura en el Municipio de Marcos Paz.',
        },
        {
          period: '2023–2026',
          title: 'Formación en desarrollo de software',
          description:
            'Docencia y acompañamiento de estudiantes en desarrollo, buenas prácticas y organización del trabajo técnico.',
        },
        {
          period: '2025–actualidad',
          title: 'Microelectrónica y formación técnica',
          description:
            'Actividad docente vinculada a microelectrónica y formación técnica en IAP Marcos Paz y Arecofix Academy.',
        },
      ],

      methodIndex: '',
      methodEyebrow: 'NUESTRA FORMA DE TRABAJAR',
      methodTitle: 'Primero entender. Después proponer.',
      methodIntro:
        'No todas las necesidades requieren la misma solución. Por eso buscamos que el proceso sea claro antes de empezar y que las decisiones tengan sentido para quien nos consulta.',
      methodSteps: [
        {
          number: '01',
          title: 'Escuchamos el contexto',
          description:
            'Queremos entender qué necesitás, qué está pasando y qué resultado esperás. La primera respuesta no siempre es una herramienta: a veces es hacer mejores preguntas.',
        },
        {
          number: '02',
          title: 'Aclaramos el alcance',
          description:
            'Conversamos sobre alternativas, tiempos, condiciones y límites. Si algo no es viable o no corresponde, preferimos decirlo desde el principio.',
        },
        {
          number: '03',
          title: 'Trabajamos con criterio',
          description:
            'Elegimos el camino técnico según el problema, no por seguir una moda. Buscamos soluciones comprensibles, mantenibles y adecuadas a cada contexto.',
        },
        {
          number: '04',
          title: 'Dejamos claro lo que sigue',
          description:
            'Explicamos el resultado, las condiciones de uso y los próximos pasos. Una buena solución también necesita comunicación y acompañamiento.',
        },
      ],

      valuesIndex: '',
      valuesEyebrow: 'LO QUE NO NEGOCIAMOS',
      valuesTitle: 'Principios que se notan en el trabajo.',
      valuesIntro:
        'Más que frases para una pared, son criterios para tomar decisiones y construir relaciones de confianza.',
      values: [
        {
          title: 'Claridad y transparencia',
          description:
            'Explicamos lo que sabemos, lo que falta comprobar y qué implica cada alternativa. La confianza necesita información entendible.',
          icon: 'fa-solid fa-magnifying-glass',
        },
        {
          title: 'Rigor técnico',
          description:
            'Damos importancia al diagnóstico, las pruebas, la documentación y las buenas prácticas. Hacerlo funcionar es importante; entender cómo y por qué también.',
          icon: 'fa-solid fa-compass-drafting',
        },
        {
          title: 'Aprendizaje compartido',
          description:
            'El conocimiento crece cuando se transmite. La formación y el intercambio técnico forman parte de la identidad de Arecofix.',
          icon: 'fa-solid fa-book-open',
        },
        {
          title: 'Innovación con propósito',
          description:
            'Incorporamos herramientas cuando resuelven algo concreto. No buscamos complejidad por sí misma: buscamos utilidad.',
          icon: 'fa-solid fa-lightbulb',
        },
        {
          title: 'Responsabilidad tecnológica',
          description:
            'Cuidamos los equipos, la información y los recursos. Promovemos la reparación y la prolongación de la vida útil cuando son opciones adecuadas.',
          icon: 'fa-solid fa-leaf',
        },
        {
          title: 'Cercanía y compromiso',
          description:
            'Nuestra historia está vinculada a Marcos Paz. Queremos crecer sin perder la atención directa y el respeto por cada persona.',
          icon: 'fa-solid fa-handshake',
        },
      ],

      faqIndex: '',
      faqEyebrow: 'ANTES DE CONTACTARNOS',
      faqTitle: 'Lo que suele ser importante saber.',
      faqIntro:
        'Algunas respuestas para entender cómo funciona Arecofix y dónde puede encajar tu necesidad.',
      faqs: [
        {
          question: '¿Arecofix es solamente un servicio técnico?',
          answer:
            'No. El servicio técnico forma parte de nuestro origen y sigue siendo una unidad importante, pero Arecofix también integra Store, Academy y Tech. Cada unidad responde a necesidades distintas dentro del mundo tecnológico.',
        },
        {
          question: '¿Cómo sé a qué unidad tengo que dirigirme?',
          answer:
            'Si necesitás diagnóstico, reparación o mantenimiento, el punto de entrada es Service. Para productos y herramientas, Store; para formación, Academy; y para evaluar una solución digital o tecnológica a medida, Tech. Si no estás seguro, escribinos y te orientamos.',
        },
        {
          question: '¿Arecofix trabaja con empresas y con particulares?',
          answer:
            'Las distintas unidades atienden necesidades de personas, profesionales y organizaciones. El alcance, la modalidad y la disponibilidad se definen según el tipo de consulta o proyecto.',
        },
        {
          question: '¿Puedo consultar por un desarrollo tecnológico que todavía no existe?',
          answer:
            'Sí. Podés contarnos el problema o la idea aunque todavía no tengas definida la solución. Primero evaluamos el objetivo, el alcance y la viabilidad. Esa conversación no significa que cualquier propuesta pueda realizarse: preferimos definirlo con honestidad.',
        },
        {
          question: '¿Cómo manejan la información de los equipos o proyectos?',
          answer:
            'La información debe tratarse con cuidado y con el acceso limitado a lo necesario para el trabajo acordado. Cuando una tarea requiere acceder a datos o realizar acciones sobre un sistema, las condiciones y los permisos deben aclararse previamente.',
        },
        {
          question: '¿Dónde está Arecofix?',
          answer:
            'Nuestra base está en Marcos Paz, provincia de Buenos Aires. La modalidad de atención depende de la unidad: algunas consultas requieren coordinación presencial y otras pueden evaluarse de manera remota.',
        },
      ],

      credentialsEyebrow: 'FORMACIÓN Y RESPALDO',
      credentialsIntro:
        'La formación continua es parte del recorrido. Compartimos aquí las credenciales disponibles y verificables.',
      credentialsTitle: 'Formación y certificaciones',

      ctaEyebrow: 'EL PRÓXIMO PASO',
      ctaTitle: 'Contanos qué necesitás resolver.',
      ctaText:
        'Puede ser una consulta, una necesidad concreta o una idea que todavía está tomando forma. Te escuchamos y vemos cuál es el mejor punto de partida.',
      ctaPrimary: 'Iniciar una conversación',
      ctaSecondary: 'Ir a contacto',
    },

    en: {
      seoTitle: 'About Arecofix | Our story and how we work',
      seoDescription:
        'Discover the story of Arecofix, its evolution from Marcos Paz and how Service, Store, Academy and Tech work together within one technology ecosystem.',

      heroEyebrow: 'ARECOFIX / ABOUT US',
      heroTitle: 'We started by solving problems.',
      heroAccent: 'The story kept growing.',
      heroIntro:
        'Arecofix began in 2020 as an independent technical service venture. Work brought new questions, new knowledge and new ways to make technology useful. Today, that evolution brings different activities together under one identity.',
      historyLink: 'Our story',
      contactLink: 'Talk to us',
      heroFacts: [
        { value: '2020', label: 'Founded' },
        { value: '4', label: 'Business units' },
        { value: 'Marcos Paz', label: 'Our home base' },
      ],
      manifestoLabel: 'ONE SHARED DIRECTION',
      locationLabel: 'Marcos Paz, Buenos Aires',
      orbitCaption: 'people · knowledge · technology',
      heroAside:
        'Arecofix did not begin as a fully designed ecosystem. It took shape as the work revealed new needs and possibilities.',

      historyIndex: '01',
      historyEyebrow: 'OUR BEGINNINGS',
      historyTitle: 'A story built through hands-on work.',
      historyLead:
        'Arecofix began in 2020 as an independent technical service venture. The goal was straightforward: solve everyday technology problems with personal attention, technical judgment and accountability.',
      historyBody:
        'Daily work revealed other needs behind each repair: finding components and tools, learning to do things better, understanding how systems worked and finding ways to organize operations.',
      historyEvolution:
        'Technical education, product sales and software development followed over time. It was not a sudden change of direction or a collection of unrelated activities. Each step widened the scope of work and connected knowledge that had once seemed separate.',
      historyClosing:
        'Today, these activities operate through four units with distinct roles and shared direction. Arecofix continues to grow from Marcos Paz while keeping the practical starting point in sight: listen to a need and work towards a possible answer.',
      videoTitle: 'Arecofix company video',
      videoCaption: 'A short audiovisual introduction to Arecofix and its work.',

      ecosystemIndex: '02',
      ecosystemEyebrow: 'HOW WE ARE ORGANIZED',
      ecosystemTitle: 'Four units, different ways to work with technology.',
      ecosystemIntro:
        'Each unit addresses a different need. Together, they can support people and organizations at different stages: solving a problem, finding tools, learning or developing something new.',
      units: [
        {
          id: 'service',
          number: '01',
          name: 'Service',
          descriptor: 'Technical support and maintenance',
          description:
            'The starting point of Arecofix. Diagnostics, repairs and maintenance with clear communication about the issue, available options and scope of work.',
          icon: 'fa-solid fa-screwdriver-wrench',
        },
        {
          id: 'store',
          number: '02',
          name: 'Store',
          descriptor: 'Products, components and tools',
          description:
            'Technology, accessories, parts and tools for people who need to equip themselves, maintain devices or carry out their own work.',
          icon: 'fa-solid fa-bag-shopping',
        },
        {
          id: 'academy',
          number: '',
          name: 'Academy',
          descriptor: 'Technical learning and knowledge',
          description:
            'Turns practical experience into learning. It supports education, knowledge sharing and the development of applicable skills.',
          icon: 'fa-solid fa-graduation-cap',
        },
        {
          id: 'tech',
          number: '',
          name: 'Tech',
          descriptor: 'Technology development and engineering',
          description:
            'The area through which Arecofix plans and develops digital and technology solutions, connecting software, electronics and automation.',
          icon: 'fa-solid fa-microchip',
        },
      ],
      managementTitle: 'Arecofix Management',
      managementText:
        'It is not a fifth commercial unit. It is the management and direction structure that coordinates priorities, processes and shared standards so the four units operate as part of one organization.',
      managementLabel: 'DIRECTION · MANAGEMENT · INTEGRATION',

      techIndex: '03',
      techEyebrow: 'TECH DIRECTION',
      techTitle: 'From software to the physical world.',
      techIntro:
        'Arecofix’s technology direction is organized around three complementary areas. They are not isolated fields: they share logic, data, electronics and solution design.',
      techAreas: [
        {
          id: 'software',
          number: '01',
          status: 'PUBLISHED WORK AND PROJECTS',
          title: 'Software development',
          description:
            'Applications, platforms and systems that help organize information, connect processes and address operational needs.',
          icon: 'fa-solid fa-code',
          examples: ['Web applications and systems', 'APIs and integrations', 'Management and data tools'],
        },
        {
          id: 'iot',
          number: '02',
          status: 'GROWING SPECIALIZATION',
          title: 'IoT and embedded systems',
          description:
            'Devices that sense their environment, process information and communicate with other systems.',
          icon: 'fa-solid fa-microchip',
          examples: ['Sensors and microcontrollers', 'Telemetry and monitoring', 'Connected devices'],
        },
        {
          id: 'robotics',
          number: '03',
          status: 'GROWING SPECIALIZATION',
          title: 'Robotics and automation',
          description:
            'Technology that brings digital logic into the physical world to control equipment, assist tasks and automate processes.',
          icon: 'fa-solid fa-robot',
          examples: ['Equipment and mechanism control', 'Task automation', 'Software and electronics integration'],
        },
      ],
      techNote:
        'Software development is supported by published work and projects. IoT, embedded systems, robotics and automation express the specialization and growth direction we are building. We prefer to be clear about what has a demonstrated track record and what is still under development.',

      founderIndex: '04',
      founderEyebrow: 'THE PERSON BEHIND IT',
      founderTitle: 'A company also carries the mark of its journey.',
      founderRole: 'FOUNDER · TECHNOLOGY DIRECTION',
      founderImageAlt: 'Ezequiel Enrico Areco, founder of Arecofix',
      founderPortraitCaption: 'Ezequiel Enrico Areco · Arecofix',
      founderBio:
        'Ezequiel Enrico Areco founded Arecofix in 2020. His professional path includes telecommunications operations and CCTV monitoring in a municipal emergency environment, systems support and infrastructure administration at the Municipality of Marcos Paz, followed by software development and technical education.',
      founderPersonal:
        'That combination shapes his approach to technology: understand the context first, protect operations and information, and explain decisions without making complex matters unnecessarily difficult. His background also includes teaching software development and microelectronics.',
      profileLink: 'Profile and experience',

      careerEyebrow: 'EXPERIENCE THAT SHAPED THE APPROACH',
      careerTitle: 'Different environments, one technical curiosity.',
      careerIntro:
        'Alongside Arecofix’s growth, its founder’s professional path brought experience in operations, infrastructure, development and teaching.',
      career: [
        {
          period: '2019–2021',
          title: 'Telecommunications and monitoring',
          description:
            'Communications operations and CCTV systems in a municipal emergency environment.',
        },
        {
          period: '2020',
          title: 'Arecofix begins',
          description:
            'The start of an independent venture focused on technical service and solving technology problems.',
        },
        {
          period: '2022–2023',
          title: 'Systems and infrastructure',
          description:
            'Technical work involving systems, databases, access management and infrastructure administration at the Municipality of Marcos Paz.',
        },
        {
          period: '2023–2026',
          title: 'Software development education',
          description:
            'Teaching and supporting students in software development, good practices and technical work organization.',
        },
        {
          period: '2025–present',
          title: 'Microelectronics and technical education',
          description:
            'Teaching activities related to microelectronics and technical education at IAP Marcos Paz and Arecofix Academy.',
        },
      ],

      methodIndex: '05',
      methodEyebrow: 'HOW WE WORK',
      methodTitle: 'Understand first. Propose second.',
      methodIntro:
        'Not every need calls for the same solution. We want the process to be clear before work begins and every decision to make sense for the person or organization asking for help.',
      methodSteps: [
        {
          number: '01',
          title: 'We listen to the context',
          description:
            'We want to understand what you need, what is happening and what outcome you expect. The first answer is not always a tool; sometimes it is asking better questions.',
        },
        {
          number: '02',
          title: 'We define the scope',
          description:
            'We discuss options, timing, conditions and limits. If something is not viable or not appropriate, we prefer to say so from the start.',
        },
        {
          number: '03',
          title: 'We work with judgment',
          description:
            'We choose a technical approach based on the problem, not on trends. We aim for solutions that are understandable, maintainable and suitable for their context.',
        },
        {
          number: '04',
          title: 'We make the next steps clear',
          description:
            'We explain the outcome, usage conditions and what comes next. A good solution also needs communication and follow-through.',
        },
      ],

      valuesIndex: '',
      valuesEyebrow: 'WHAT WE STAND BY',
      valuesTitle: 'Principles that show up in the work.',
      valuesIntro:
        'More than statements on a wall, these are criteria for making decisions and building trust.',
      values: [
        {
          title: 'Clarity and transparency',
          description:
            'We explain what we know, what still needs to be checked and what each option involves. Trust needs understandable information.',
          icon: 'fa-solid fa-magnifying-glass',
        },
        {
          title: 'Technical rigor',
          description:
            'We value diagnostics, testing, documentation and good practices. Making something work matters; understanding how and why matters too.',
          icon: 'fa-solid fa-compass-drafting',
        },
        {
          title: 'Shared learning',
          description:
            'Knowledge grows when it is shared. Education and technical exchange are part of Arecofix’s identity.',
          icon: 'fa-solid fa-book-open',
        },
        {
          title: 'Purposeful innovation',
          description:
            'We adopt tools when they solve a real problem. We are not looking for complexity for its own sake; we are looking for usefulness.',
          icon: 'fa-solid fa-lightbulb',
        },
        {
          title: 'Technology responsibility',
          description:
            'We take care of devices, information and resources. We support repair and longer product life when they are appropriate options.',
          icon: 'fa-solid fa-leaf',
        },
        {
          title: 'Proximity and commitment',
          description:
            'Our story is connected to Marcos Paz. We want to grow without losing direct communication and respect for every person.',
          icon: 'fa-solid fa-handshake',
        },
      ],

      faqIndex: '',
      faqEyebrow: 'BEFORE YOU CONTACT US',
      faqTitle: 'A few things worth knowing.',
      faqIntro:
        'Some answers to help you understand Arecofix and where your needs may fit.',
      faqs: [
        {
          question: 'Is Arecofix only a technical service business?',
          answer:
            'No. Technical service is part of our origin and remains an important unit, but Arecofix also brings together Store, Academy and Tech. Each unit addresses different needs related to technology.',
        },
        {
          question: 'How do I know which unit to contact?',
          answer:
            'For diagnostics, repairs or maintenance, start with Service. For products and tools, Store; for education, Academy; and for a custom digital or technology solution, Tech. If you are unsure, contact us and we will point you in the right direction.',
        },
        {
          question: 'Does Arecofix work with businesses and individuals?',
          answer:
            'Our different units address the needs of individuals, professionals and organizations. Scope, delivery method and availability depend on the type of request or project.',
        },
        {
          question: 'Can I ask about a technology project that is not fully defined yet?',
          answer:
            'Yes. You can tell us about the problem or idea even if you have not defined the solution. We first review the goal, scope and feasibility. That conversation does not mean every proposal can be delivered; we prefer to establish that honestly.',
        },
        {
          question: 'How do you handle device or project information?',
          answer:
            'Information should be handled carefully, with access limited to what is needed for the agreed work. When a task requires access to data or actions on a system, conditions and permissions should be clarified in advance.',
        },
        {
          question: 'Where is Arecofix based?',
          answer:
            'Our home base is Marcos Paz, Buenos Aires Province. The service method depends on the unit: some requests require in-person coordination, while others can be assessed remotely.',
        },
      ],

      credentialsEyebrow: 'EDUCATION AND CREDENTIALS',
      credentialsIntro:
        'Continuous learning is part of the journey. This section brings together available and verifiable credentials.',
      credentialsTitle: 'Education and certifications',

      ctaEyebrow: 'THE NEXT STEP',
      ctaTitle: 'Tell us what you need to solve.',
      ctaText:
        'It may be a question, a specific need or an idea that is still taking shape. We will listen and help identify a sensible starting point.',
      ctaPrimary: 'Start a conversation',
      ctaSecondary: 'Go to contact',
    },
  };


  readonly content$: Observable<AboutPageContent> = this.preferencesService.language$.pipe(
    map((language) => (language === 'en' ? this.content.en : this.content.es)),
    tap((content) => this.updateSeo(content)),
  );

  toggleFaq(index: number): void {
    this.expandedFaqIndex = this.expandedFaqIndex === index ? null : index;
  }

  scrollToHistory(event: MouseEvent): void {
    event.preventDefault();

    document.getElementById('about-history')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  private updateSeo(content: AboutPageContent): void {
    this.title.setTitle(content.seoTitle);
    this.meta.updateTag({ name: 'description', content: content.seoDescription });
    this.meta.updateTag({ property: 'og:title', content: content.seoTitle });
    this.meta.updateTag({ property: 'og:description', content: content.seoDescription });
  }
}

