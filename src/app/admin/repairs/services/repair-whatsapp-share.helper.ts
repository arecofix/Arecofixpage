import { RepairStatus } from '@app/features/repairs/domain/entities/repair.entity';
import { environment } from '@env/environment';

export interface RepairWhatsappShareParams {
  customerPhone: string;
  customerName: string;
  device: string;
  trackingUrl: string;
  trackingCode: string;
  cost: number;
  statusId: number;
}

export function buildRepairWhatsappUrl(params: RepairWhatsappShareParams): string {
  const { customerPhone, customerName, device, trackingUrl, trackingCode, cost, statusId } =
    params;
  const reviewUrl = environment.contact.socialMedia.googleMaps;
  let message = '';

  switch (statusId) {
    case RepairStatus.PENDING_DIAGNOSIS:
      message = `*Arecofix - Equipo Recibido*\n\nHola ${customerName}, recibimos tu ${device}. Podés seguir el estado de tu reparación en tiempo real aquí:\n\n${trackingUrl}\n\n¡Gracias por elegirnos!`;
      break;
    case RepairStatus.SUPPLY_MANAGEMENT:
      message = `*Arecofix - Presupuesto / Repuestos*\n\nHola ${customerName}, tenemos novedades sobre el presupuesto o repuestos para tu ${device}. Podés ver los detalles aquí:\n\n${trackingUrl}\n\nPor favor comunícate con nosotros para coordinar. ¡Gracias!`;
      break;
    case RepairStatus.IN_PROGRESS:
      message = `*Arecofix - En Reparación*\n\nHola ${customerName}, te informamos que tu ${device} ya se encuentra en servicio técnico. Podés seguir el progreso en tiempo real aquí:\n\n${trackingUrl}`;
      break;
    case RepairStatus.QUALITY_CONTROL:
      message = `*Arecofix - Control de Calidad*\n\nHola ${customerName}, tu ${device} está siendo evaluado en el control de calidad final. Seguí el estado aquí:\n\n${trackingUrl}`;
      break;
    case RepairStatus.READY_FOR_PICKUP:
      message = `*Arecofix - ¡Tu equipo está LISTO!*\n\nHola ${customerName}, te avisamos que tu ${device} ya está reparado y listo para retirar. El costo final es de $${cost.toLocaleString('es-AR')}.\n\nTe esperamos en nuestra sucursal. Código de seguimiento: *${trackingCode}*\n\nPodés ver la orden completa aquí:\n${trackingUrl}\n\n¿Qué te pareció nuestro servicio? Déjanos tu reseña: ${reviewUrl}`;
      break;
    case RepairStatus.DELIVERED:
      message = `*Arecofix - ¡Equipo Entregado!*\n\nHola ${customerName}, fue un gusto ayudarte con la reparación de tu ${device}. Si estás conforme con nuestro servicio, nos ayudaría mucho que nos dejes una reseña en Google:\n\n${reviewUrl}\n\n¡Muchas gracias!`;
      break;
    case RepairStatus.CANCELLED:
      message = `*Arecofix - Reparación Cancelada*\n\nHola ${customerName}, te informamos que la orden para tu ${device} fue cancelada. Podés ver los detalles aquí:\n\n${trackingUrl}`;
      break;
    default:
      message = `Hola ${customerName}, tu ${device} está en reparación. Podés seguir el estado en tiempo real aquí: ${trackingUrl}`;
      break;
  }

  return `https://wa.me/${customerPhone}?text=${encodeURIComponent(message)}`;
}
