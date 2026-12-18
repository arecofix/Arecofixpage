// Tipos compartidos de la función send-whatsapp.

export interface DirectMessagePayload {
  tenant_id: string;
  to: string;
  type: 'template' | 'text';
  template?: Record<string, unknown>;
  text?: Record<string, unknown>;
}

export interface MassMessagePayload {
  tenant_id: string;
  targetType: 'suppliers' | 'clients';
  messageTemplate: string;
  templateLanguage: string;
  variables?: string[];
  testNumber?: string;
}

export interface TenantWhatsAppConfig {
  whatsapp_access_token: string | null;
  whatsapp_phone_id: string | null;
  whatsapp_enabled: boolean | null;
}

export interface SendResult {
  phone: string;
  status: 'sent' | 'failed' | 'network_fail';
  error?: unknown;
}

export type WhatsAppPayload = DirectMessagePayload | MassMessagePayload;
