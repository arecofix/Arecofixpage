import { ChangeDetectionStrategy, Component } from '@angular/core';

interface ServiceItem {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly description: string;
  readonly tasks: readonly string[];
}

interface ProcessStep {
  readonly number: string;
  readonly title: string;
  readonly description: string;
}

@Component({
  selector: 'app-electricista-home',
  standalone: true,
  imports: [],
  templateUrl: './electricista-home.component.html',
  styleUrls: ['./electricista-home.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZonaNorteHomeComponent {
  /**
   * Datos de contacto de la sucursal.
   * Confirmá que estos números correspondan al servicio eléctrico antes de publicar.
   */
  private readonly whatsappNumber = '5491563049494';
  private readonly phoneNumber = '0111563049494';

  readonly services: readonly ServiceItem[] = [
    {
      id: 'instalaciones',
      icon: 'fa-plug',
      title: 'Instalaciones eléctricas',
      description:
        'Instalación y adecuación de circuitos eléctricos para viviendas, comercios y espacios de trabajo.',
      tasks: [
        'Instalación de tomacorrientes e interruptores',
        'Nuevos puntos de luz y luminarias',
        'Cableado y tendido de circuitos',
        'Ampliaciones y reformas eléctricas',
      ],
    },
    {
      id: 'reparaciones',
      icon: 'fa-screwdriver-wrench',
      title: 'Reparaciones domiciliarias',
      description:
        'Diagnóstico y solución de fallas eléctricas habituales para recuperar el funcionamiento de la instalación.',
      tasks: [
        'Cortes de energía en circuitos',
        'Interruptores y tomas que no funcionan',
        'Luces que parpadean o no encienden',
        'Detección de fallas y conexiones defectuosas',
      ],
    },
    {
      id: 'tableros',
      icon: 'fa-table-cells',
      title: 'Tableros y protecciones',
      description:
        'Revisión, ordenamiento y adecuación de tableros eléctricos y sus dispositivos de protección.',
      tasks: [
        'Revisión de tableros eléctricos',
        'Reemplazo de térmicas defectuosas',
        'Instalación o revisión de disyuntores',
        'Identificación y organización de circuitos',
      ],
    },
    {
      id: 'iluminacion',
      icon: 'fa-lightbulb',
      title: 'Iluminación',
      description:
        'Soluciones de iluminación interior y exterior, desde el recambio hasta la instalación de nuevos puntos.',
      tasks: [
        'Instalación de artefactos y luminarias',
        'Iluminación LED',
        'Sensores y temporizadores',
        'Iluminación de patios y espacios comunes',
      ],
    },
    {
      id: 'mantenimiento',
      icon: 'fa-house-circle-check',
      title: 'Mantenimiento eléctrico',
      description:
        'Controles preventivos para detectar anomalías y reducir el riesgo de interrupciones o fallas.',
      tasks: [
        'Inspección visual de instalaciones',
        'Revisión de conexiones accesibles',
        'Detección de calentamientos anormales',
        'Recomendaciones de mejora',
      ],
    },
    {
      id: 'comercios',
      icon: 'fa-store',
      title: 'Electricidad para comercios',
      description:
        'Trabajos eléctricos para locales y oficinas, coordinados según las necesidades del espacio.',
      tasks: [
        'Adecuación de tomas y circuitos',
        'Instalación de iluminación comercial',
        'Revisión de tableros',
        'Ampliaciones y mantenimiento',
      ],
    },
  ];

  readonly processSteps: readonly ProcessStep[] = [
    {
      number: '01',
      title: 'Contanos qué necesitás',
      description:
        'Describí la falla o el trabajo que querés realizar y, si podés, enviá fotos o videos.',
    },
    {
      number: '02',
      title: 'Evaluamos el trabajo',
      description:
        'Revisamos la información y coordinamos una visita cuando sea necesario para diagnosticar.',
    },
    {
      number: '03',
      title: 'Recibís un presupuesto',
      description:
        'Te explicamos el trabajo propuesto, los materiales necesarios y las condiciones antes de comenzar.',
    },
    {
      number: '04',
      title: 'Realizamos el servicio',
      description:
        'Una vez aprobado el presupuesto, coordinamos la ejecución y verificamos el funcionamiento.',
    },
  ];

  contactarWhatsApp(message?: string): void {
    const defaultMessage =
      'Hola, quiero consultar por un servicio de electricidad domiciliaria.';
    const text = encodeURIComponent(message ?? defaultMessage);
    const url = `https://wa.me/${this.whatsappNumber}?text=${text}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  consultarServicio(serviceTitle: string): void {
    this.contactarWhatsApp(
      `Hola, quiero consultar por el servicio de ${serviceTitle}. ¿Podrían asesorarme?`,
    );
  }

  llamarTelefono(): void {
    window.location.href = `tel:${this.phoneNumber}`;
  }
}
