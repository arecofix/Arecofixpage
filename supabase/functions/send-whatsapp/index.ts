// Entrypoint de send-whatsapp: sólo orquesta el flujo.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { handleDirectMessage } from './handlers/direct.ts';
import { handleMassMessage } from './handlers/mass.ts';
import type {
  MassMessagePayload,
  TenantWhatsAppConfig,
  WhatsAppPayload,
} from './types.ts';
import {
  errorResponse,
  isDirectPayload,
  jsonResponse,
  requireEnv,
} from './utils.ts';

async function loadTenantConfig(
  supabaseAdmin: SupabaseClient,
  tenantId: string,
): Promise<TenantWhatsAppConfig> {
  const { data, error } = await supabaseAdmin
    .from('tenants')
    .select('whatsapp_access_token, whatsapp_phone_id, whatsapp_enabled')
    .eq('id', tenantId)
    .single();

  if (error || !data) {
    throw new Error('Tenant not found or error retrieving tenant data.');
  }
  return data as TenantWhatsAppConfig;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  try {
    const payload = (await req.json()) as WhatsAppPayload;
    const tenantId = payload?.tenant_id;
    if (!tenantId) {
      throw new Error('Missing tenant_id in payload.');
    }

    // Cliente admin con service role para leer credenciales del tenant.
    const supabaseAdmin = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    );

    const tenantData = await loadTenantConfig(supabaseAdmin, tenantId);

    if (!tenantData.whatsapp_enabled) {
      return jsonResponse({
        success: false,
        message: 'WhatsApp integration is not enabled for this tenant.',
      }, 200);
    }

    const accessToken = tenantData.whatsapp_access_token;
    const phoneId = tenantData.whatsapp_phone_id;
    if (!accessToken || !phoneId) {
      return jsonResponse({
        success: false,
        message: 'Missing WhatsApp API configuration for this tenant.',
      }, 200);
    }

    if (isDirectPayload(payload)) {
      return await handleDirectMessage(payload, phoneId, accessToken);
    }

    return await handleMassMessage(
      payload as MassMessagePayload,
      tenantId,
      phoneId,
      accessToken,
      supabaseAdmin,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return errorResponse(message, 400);
  }
});
