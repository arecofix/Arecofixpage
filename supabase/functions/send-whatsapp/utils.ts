// Utilidades compartidas de send-whatsapp.
import type { DirectMessagePayload, WhatsAppPayload } from './types.ts';

/** Quita todo carácter que no sea dígito del número de teléfono. */
export function formatPhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Construye una respuesta JSON con el status indicado. */
export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Respuesta de error estándar de la función. */
export function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ success: false, error: message }, status);
}

/** Type guard para distinguir el payload de envío directo del masivo. */
export function isDirectPayload(payload: WhatsAppPayload): payload is DirectMessagePayload {
  const candidate = payload as Partial<DirectMessagePayload>;
  return typeof candidate.to === 'string' && candidate.to.length > 0 &&
    typeof candidate.type === 'string';
}

/** Lee una variable de entorno obligatoria o lanza un error claro. */
export function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
