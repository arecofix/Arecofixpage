export interface AboutFact {
  readonly value: string;
  readonly label: string;
}

export interface BusinessUnit {
  readonly id: 'service' | 'store' | 'academy' | 'tech';
  readonly number: string;
  readonly name: string;
  readonly descriptor: string;
  readonly description: string;
  readonly icon: string;
}

export interface TechnologyArea {
  readonly id: 'software' | 'iot' | 'robotics';
  readonly number: string;
  readonly status: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly examples: readonly string[];
}

export interface CareerMilestone {
  readonly period: string;
  readonly title: string;
  readonly description: string;
}

export interface MethodStep {
  readonly number: string;
  readonly title: string;
  readonly description: string;
}

export interface CompanyValue {
  readonly title: string;
  readonly description: string;
  readonly icon: string;
}

export interface AboutFaq {
  readonly question: string;
  readonly answer: string;
}

export interface AboutPageContent {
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

export const NOSOTROS_CONTENT: Record<'es' | 'en', AboutPageContent> = {
    es: {
      seoTitle: 'Sobre Arecofix | Nuestra historia y forma de trabajar',
      seoDescription:
        'ConocÃ© la historia de Arecofix, su evoluciÃ³n desde Marcos Paz y cÃ³mo se conectan Service, Store, Academy y Tech dentro de un mismo ecosistema tecnolÃ³gico.',

      heroEyebrow: 'ARECOFIX / QUIÃ‰NES SOMOS',
      heroTitle: 'Empezamos resolviendo problemas.',
      heroAccent: 'La historia siguiÃ³ creciendo.',
      heroIntro:
        'Expertos en aprovechar el apalancamiento que da la tecnologia.',
      historyLink: 'Conocer nuestra historia',
      contactLink: 'Hablar con nosotros',
      heroFacts: [
        { value: '2020', label: 'AÃ±o de inicio' },
        { value: '4', label: 'Unidades de negocio' },
        { value: 'Marcos Paz', label: 'Nuestra base' },
      ],
      manifestoLabel: 'UNA MISMA DIRECCIÃ“N',
      locationLabel: 'Marcos Paz, Buenos Aires',
      orbitCaption: 'personas Â· conocimiento Â· tecnologÃ­a',
      heroAside:
        'No naciÃ³ como un ecosistema diseÃ±ado de antemano. Fue tomando forma a medida que el trabajo mostraba nuevas necesidades y posibilidades.',

      historyIndex: '01',
      historyEyebrow: 'EL ORIGEN',
      historyTitle: 'Una historia que se fue construyendo en el trabajo.',
      historyLead:
        'Arecofix naciÃ³ en 2020 como un emprendimiento personal de servicio tÃ©cnico. Con el tiempo aparecieron nuevas necesidades conseguir componentes, aprender a hacer mejor las  cosas, organizar sistemas y formar a otros.',
      historyBody:
        'y asi fue como nos convertimos en la Ãºnica empresa dedicada a resolver problemas cotidianos de tecnologÃ­a con atenciÃ³n cercana, criterio tÃ©cnico y responsabilidad.',
      historyEvolution:
        'Con el tiempo se sumaron la formaciÃ³n tÃ©cnica, la comercializaciÃ³n de productos y el desarrollo de software. No fue un cambio repentino ni una colecciÃ³n de actividades sin relaciÃ³n: cada paso ampliÃ³ el campo de trabajo y conectÃ³ conocimientos que antes parecÃ­an separados.',
      historyClosing:
        'Hoy esas actividades conviven bajo una misma identidad.',
      videoTitle: 'Video institucional de Arecofix',
      videoCaption: 'Un recorrido audiovisual por la identidad y el trabajo de Arecofix.',

      ecosystemIndex: '02',
      ecosystemEyebrow: 'CÃ“MO NOS ORGANIZAMOS',
      ecosystemTitle: 'Cuatro unidades, distintas formas de estar cerca de la tecnologÃ­a.',
      ecosystemIntro:
        'Cada una responde a una necesidad diferente. Juntas permiten acompaÃ±ar a una persona o a una organizaciÃ³n en distintas etapas: resolver, equiparse, aprender o desarrollar algo nuevo.',
      units: [
        {
          id: 'service',
          number: '01',
          name: 'Servicio',
          descriptor: 'AtenciÃ³n tÃ©cnica y mantenimiento',
          description:
            'Es el punto de partida de Arecofix. DiagnÃ³stico, reparaciÃ³n y mantenimiento con comunicaciÃ³n clara sobre el problema, las alternativas y el alcance del trabajo.',
          icon: 'fa-solid fa-screwdriver-wrench',
        },
        {
          id: 'store',
          number: '02',
          name: 'Tienda',
          descriptor: 'Productos, componentes y herramientas',
          description:
            'Acerca tecnologÃ­a, accesorios, repuestos y herramientas para quienes necesitan equiparse, mantener sus dispositivos o llevar adelante sus propios trabajos.',
          icon: 'fa-solid fa-bag-shopping',
        },
        {
          id: 'academy',
          number: '',
          name: 'Academia',
          descriptor: 'FormaciÃ³n y conocimiento tÃ©cnico',
          description:
            'Transforma la experiencia prÃ¡ctica en aprendizaje. Promueve la formaciÃ³n, el intercambio de conocimientos y el desarrollo de habilidades aplicables.',
          icon: 'fa-solid fa-graduation-cap',
        },
        {
          id: 'tech',
          number: '',
          name: 'Tech',
          descriptor: 'Desarrollo e ingenierÃ­a tecnolÃ³gica',
          description:
            'Es el espacio desde el que Arecofix proyecta y desarrolla soluciones digitales y tecnolÃ³gicas, conectando software, electrÃ³nica y automatizaciÃ³n.',
          icon: 'fa-solid fa-microchip',
        },
      ],
      managementTitle: 'Arecofix Management',
      managementText:
        'No es una quinta unidad comercial. Es la estructura de direcciÃ³n y gestiÃ³n que coordina prioridades, procesos y criterios comunes para que las cuatro unidades trabajen como parte de una misma organizaciÃ³n.',
      managementLabel: 'DIRECCIÃ“N Â· GESTIÃ“N Â· INTEGRACIÃ“N',

      techIndex: '03',
      techEyebrow: 'LA DIRECCIÃ“N DE TECH',
      techTitle: 'Del software al mundo fÃ­sico.',
      techIntro:
        'La evoluciÃ³n tecnolÃ³gica de Arecofix se ordena alrededor de tres Ã¡reas que se complementan. No son compartimentos aislados: comparten lÃ³gica, datos, electrÃ³nica y diseÃ±o de soluciones.',
      techAreas: [
        {
          id: 'software',
          number: '01',
          status: 'TRABAJO Y PROYECTOS PUBLICADOS',
          title: 'Desarrollo de software',
          description:
            'Aplicaciones, plataformas y sistemas que ayudan a organizar informaciÃ³n, conectar procesos y resolver necesidades operativas.',
          icon: 'fa-solid fa-code',
          examples: ['Aplicaciones y sistemas web', 'APIs e integraciones', 'Herramientas de gestiÃ³n y datos'],
        },
        {
          id: 'iot',
          number: '02',
          status: 'LÃNEA DE ESPECIALIZACIÃ“N',
          title: 'IoT y sistemas embebidos',
          description:
            'Dispositivos que perciben lo que sucede en el entorno, procesan informaciÃ³n y se comunican con otros sistemas.',
          icon: 'fa-solid fa-microchip',
          examples: ['Sensores y microcontroladores', 'TelemetrÃ­a y monitoreo', 'Dispositivos conectados'],
        },
        {
          id: 'robotics',
          number: '03',
          status: 'LÃNEA DE ESPECIALIZACIÃ“N',
          title: 'RobÃ³tica y automatizaciÃ³n',
          description:
            'TecnologÃ­a que lleva la lÃ³gica digital al mundo fÃ­sico para controlar equipos, asistir tareas y automatizar procesos.',
          icon: 'fa-solid fa-robot',
          examples: ['Control de equipos y mecanismos', 'AutomatizaciÃ³n de tareas', 'IntegraciÃ³n de software y electrÃ³nica'],
        },
      ],
      techNote:
        'El desarrollo de software cuenta con trabajos y proyectos publicados. IoT, sistemas embebidos, robÃ³tica y automatizaciÃ³n expresan la direcciÃ³n de especializaciÃ³n y crecimiento que estamos construyendo. Preferimos explicar con claridad quÃ© tiene recorrido demostrado y quÃ© estamos desarrollando.',

      founderIndex: '04',
      founderEyebrow: 'QUIÃ‰N ESTÃ DETRÃS',
      founderTitle: 'Una empresa tambiÃ©n lleva la marca de su recorrido.',
      founderRole: 'FUNDADOR Â· DIRECCIÃ“N TECNOLÃ“GICA',
      founderImageAlt: 'Ezequiel Enrico Areco, fundador de Arecofix',
      founderPortraitCaption: 'Ezequiel Enrico Areco Â· Arecofix',
      founderBio:
        'Ezequiel Enrico Areco fundÃ³ Arecofix en 2020. Su recorrido profesional pasÃ³ por la operaciÃ³n de telecomunicaciones y el monitoreo CCTV en el Ã¡mbito municipal de emergencias, el soporte de sistemas y la administraciÃ³n de infraestructura en el Municipio de Marcos Paz, y luego por el desarrollo de software y la formaciÃ³n tÃ©cnica.',
      founderPersonal:
        'Esa combinaciÃ³n influye en su manera de pensar la tecnologÃ­a: entender primero el contexto, cuidar la operaciÃ³n y la informaciÃ³n, y explicar las decisiones sin convertir lo complejo en algo innecesariamente difÃ­cil. Su trayectoria tambiÃ©n incluye tareas de enseÃ±anza en desarrollo de software y microelectrÃ³nica.',
      profileLink: 'Perfil y trayectoria',

      careerEyebrow: 'EXPERIENCIA QUE FORMÃ“ LA MIRADA',
      careerTitle: 'Distintos entornos, una misma curiosidad tÃ©cnica.',
      careerIntro:
        'AdemÃ¡s de la evoluciÃ³n de Arecofix, el recorrido profesional de su fundador fue sumando experiencia en operaciÃ³n, infraestructura, desarrollo y enseÃ±anza.',
      career: [
        {
          period: '2019â€“2021',
          title: 'Telecomunicaciones y monitoreo',
          description:
            'OperaciÃ³n de comunicaciones y sistemas CCTV en un entorno municipal de emergencias.',
        },
        {
          period: '2020',
          title: 'Inicio de Arecofix',
          description:
            'Comienzo del emprendimiento personal orientado al servicio tÃ©cnico y la resoluciÃ³n de problemas tecnolÃ³gicos.',
        },
        {
          period: '2022â€“2023',
          title: 'Sistemas e infraestructura',
          description:
            'Trabajo tÃ©cnico en sistemas, bases de datos, accesos y administraciÃ³n de infraestructura en el Municipio de Marcos Paz.',
        },
        {
          period: '2023â€“2026',
          title: 'FormaciÃ³n en desarrollo de software',
          description:
            'Docencia y acompaÃ±amiento de estudiantes en desarrollo, buenas prÃ¡cticas y organizaciÃ³n del trabajo tÃ©cnico.',
        },
        {
          period: '2025â€“actualidad',
          title: 'MicroelectrÃ³nica y formaciÃ³n tÃ©cnica',
          description:
            'Actividad docente vinculada a microelectrÃ³nica y formaciÃ³n tÃ©cnica en IAP Marcos Paz y Arecofix Academy.',
        },
      ],

      methodIndex: '',
      methodEyebrow: 'NUESTRA FORMA DE TRABAJAR',
      methodTitle: 'Primero entender. DespuÃ©s proponer.',
      methodIntro:
        'No todas las necesidades requieren la misma soluciÃ³n. Por eso buscamos que el proceso sea claro antes de empezar y que las decisiones tengan sentido para quien nos consulta.',
      methodSteps: [
        {
          number: '01',
          title: 'Escuchamos el contexto',
          description:
            'Queremos entender quÃ© necesitÃ¡s, quÃ© estÃ¡ pasando y quÃ© resultado esperÃ¡s. La primera respuesta no siempre es una herramienta: a veces es hacer mejores preguntas.',
        },
        {
          number: '02',
          title: 'Aclaramos el alcance',
          description:
            'Conversamos sobre alternativas, tiempos, condiciones y lÃ­mites. Si algo no es viable o no corresponde, preferimos decirlo desde el principio.',
        },
        {
          number: '03',
          title: 'Trabajamos con criterio',
          description:
            'Elegimos el camino tÃ©cnico segÃºn el problema, no por seguir una moda. Buscamos soluciones comprensibles, mantenibles y adecuadas a cada contexto.',
        },
        {
          number: '04',
          title: 'Dejamos claro lo que sigue',
          description:
            'Explicamos el resultado, las condiciones de uso y los prÃ³ximos pasos. Una buena soluciÃ³n tambiÃ©n necesita comunicaciÃ³n y acompaÃ±amiento.',
        },
      ],

      valuesIndex: '',
      valuesEyebrow: 'LO QUE NO NEGOCIAMOS',
      valuesTitle: 'Principios que se notan en el trabajo.',
      valuesIntro:
        'MÃ¡s que frases para una pared, es el criterio que usamos para tomar decisiones.',
      values: [
        {
          title: 'Claridad y transparencia',
          description:
            'Explicamos lo que sabemos, lo que falta comprobar y quÃ© implica cada alternativa.',
          icon: 'fa-solid fa-magnifying-glass',
        },
        {
          title: 'Rigor tÃ©cnico',
          description:
            'Damos importancia al diagnÃ³stico, las pruebas y las buenas prÃ¡cticas. Hacerlo funcionar importa. Entender cÃ³mo y por quÃ© tambiÃ©n.',
          icon: 'fa-solid fa-compass-drafting',
        },
        {
          title: 'Aprendizaje compartido',
          description:
            'El conocimiento crece cuando se transmite. La formaciÃ³n forma parte de la identidad de Arecofix.',
          icon: 'fa-solid fa-book-open',
        },
        {
          title: 'InnovaciÃ³n con propÃ³sito',
          description:
            'Incorporamos herramientas cuando resuelven algo concreto. Buscamos utilidad, no complejidad innecesaria.',
          icon: 'fa-solid fa-lightbulb',
        },
        {
          title: 'Responsabilidad tecnolÃ³gica',
          description:
            'Cuidamos los equipos, la informaciÃ³n y los recursos. Preferimos reparar y prolongar la vida Ãºtil cuando es una opciÃ³n adecuada.',
          icon: 'fa-solid fa-leaf',
        },
        {
          title: 'CercanÃ­a y compromiso',
          description:
            'Nuestra historia estÃ¡ vinculada a Marcos Paz. Queremos crecer sin perder la atenciÃ³n directa y el respeto por cada persona.',
          icon: 'fa-solid fa-handshake',
        },
      ],

      faqIndex: '',
      faqEyebrow: 'ANTES DE CONTACTARNOS',
      faqTitle: 'Lo que suele ser importante saber.',
      faqIntro:
        'Algunas respuestas para entender cÃ³mo funciona Arecofix y dÃ³nde puede encajar tu necesidad.',
      faqs: [
        {
          question: 'Â¿Arecofix es solamente un servicio tÃ©cnico?',
          answer:
            'No. El servicio tÃ©cnico forma parte de nuestro origen y sigue siendo una unidad importante, pero Arecofix tambiÃ©n integra Store, Academy y Tech. Cada unidad responde a necesidades distintas dentro del mundo tecnolÃ³gico.',
        },
        {
          question: 'Â¿CÃ³mo sÃ© a quÃ© unidad tengo que dirigirme?',
          answer:
            'Si necesitÃ¡s diagnÃ³stico, reparaciÃ³n o mantenimiento, el punto de entrada es Service. Para productos y herramientas, Store; para formaciÃ³n, Academy; y para evaluar una soluciÃ³n digital o tecnolÃ³gica a medida, Tech. Si no estÃ¡s seguro, escribinos y te orientamos.',
        },
        {
          question: 'Â¿Arecofix trabaja con empresas y con particulares?',
          answer:
            'Las distintas unidades atienden necesidades de personas, profesionales y organizaciones. El alcance, la modalidad y la disponibilidad se definen segÃºn el tipo de consulta o proyecto.',
        },
        {
          question: 'Â¿Puedo consultar por un desarrollo tecnolÃ³gico que todavÃ­a no existe?',
          answer:
            'SÃ­. PodÃ©s contarnos el problema o la idea aunque todavÃ­a no tengas definida la soluciÃ³n. Primero evaluamos el objetivo, el alcance y la viabilidad. Esa conversaciÃ³n no significa que cualquier propuesta pueda realizarse: preferimos definirlo con honestidad.',
        },
        {
          question: 'Â¿CÃ³mo manejan la informaciÃ³n de los equipos o proyectos?',
          answer:
            'La informaciÃ³n debe tratarse con cuidado y con el acceso limitado a lo necesario para el trabajo acordado. Cuando una tarea requiere acceder a datos o realizar acciones sobre un sistema, las condiciones y los permisos deben aclararse previamente.',
        },
        {
          question: 'Â¿DÃ³nde estÃ¡ Arecofix?',
          answer:
            'Nuestra base estÃ¡ en Marcos Paz, provincia de Buenos Aires. La modalidad de atenciÃ³n depende de la unidad: algunas consultas requieren coordinaciÃ³n presencial y otras pueden evaluarse de manera remota.',
        },
      ],

      credentialsEyebrow: 'FORMACIÃ“N Y RESPALDO',
      credentialsIntro:
        'La formaciÃ³n continua es parte del recorrido. Compartimos aquÃ­ las credenciales disponibles y verificables.',
      credentialsTitle: 'FormaciÃ³n y certificaciones',

      ctaEyebrow: 'EL PRÃ“XIMO PASO',
      ctaTitle: 'Contanos quÃ© necesitÃ¡s resolver.',
      ctaText:
        'Puede ser una consulta, una necesidad concreta o una idea que todavÃ­a estÃ¡ tomando forma. Te escuchamos y vemos cuÃ¡l es el mejor punto de partida.',
      ctaPrimary: 'Iniciar una conversaciÃ³n',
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
      orbitCaption: 'people Â· knowledge Â· technology',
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
      managementLabel: 'DIRECTION Â· MANAGEMENT Â· INTEGRATION',

      techIndex: '03',
      techEyebrow: 'TECH DIRECTION',
      techTitle: 'From software to the physical world.',
      techIntro:
        'Arecofixâ€™s technology direction is organized around three complementary areas. They are not isolated fields: they share logic, data, electronics and solution design.',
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
      founderRole: 'FOUNDER Â· TECHNOLOGY DIRECTION',
      founderImageAlt: 'Ezequiel Enrico Areco, founder of Arecofix',
      founderPortraitCaption: 'Ezequiel Enrico Areco Â· Arecofix',
      founderBio:
        'Ezequiel Enrico Areco founded Arecofix in 2020. His professional path includes telecommunications operations and CCTV monitoring in a municipal emergency environment, systems support and infrastructure administration at the Municipality of Marcos Paz, followed by software development and technical education.',
      founderPersonal:
        'That combination shapes his approach to technology: understand the context first, protect operations and information, and explain decisions without making complex matters unnecessarily difficult. His background also includes teaching software development and microelectronics.',
      profileLink: 'Profile and experience',

      careerEyebrow: 'EXPERIENCE THAT SHAPED THE APPROACH',
      careerTitle: 'Different environments, one technical curiosity.',
      careerIntro:
        'Alongside Arecofixâ€™s growth, its founderâ€™s professional path brought experience in operations, infrastructure, development and teaching.',
      career: [
        {
          period: '2019â€“2021',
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
          period: '2022â€“2023',
          title: 'Systems and infrastructure',
          description:
            'Technical work involving systems, databases, access management and infrastructure administration at the Municipality of Marcos Paz.',
        },
        {
          period: '2023â€“2026',
          title: 'Software development education',
          description:
            'Teaching and supporting students in software development, good practices and technical work organization.',
        },
        {
          period: '2025â€“present',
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
            'Knowledge grows when it is shared. Education and technical exchange are part of Arecofixâ€™s identity.',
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
