// Handler de envío masivo (proveedores, clientes o número de prueba).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MassMessagePayload, SendResult } from '../types.ts';
import { formatPhone, jsonResponse } from '../utils.ts';

async function resolveRecipients(
  payload: MassMessagePayload,
  tenantId: string,
  supabaseAdmin: SupabaseClient,
): Promise<string[]> {
  if (payload.testNumber) {
    return [payload.testNumber];
  }

  if (payload.targetType === 'suppliers') {
    const { data: suppliers, error } = await supabaseAdmin
      .from('suppliers')
      .select('phone')
      .eq('is_active', true)
      .eq('tenant_id', tenantId);
    if (error) throw error;
    return (suppliers ?? [])
      .map((supplier: { phone?: string | null }) => supplier.phone)
      .filter((phone): phone is string => Boolean(phone));
  }

  if (payload.targetType === 'clients') {
    const { data: clients, error } = await supabaseAdmin
      .from('profiles')
      .select('phone')
      .eq('is_active', true)
      .eq('role', 'user')
      .eq('tenant_id', tenantId);
    if (error) throw error;
    return (clients ?? [])
      .map((client: { phone?: string | null }) => client.phone)
      .filter((phone): phone is string => Boolean(phone));
  }

  throw new Error('Invalid payload format.');
}

export async function handleMassMessage(
  payload: MassMessagePayload,
  tenantId: string,
  phoneId: string,
  accessToken: string,
  supabaseAdmin: SupabaseClient,
): Promise<Response> {
  const recipients = await resolveRecipients(payload, tenantId, supabaseAdmin);

  if (recipients.length === 0) {
    return jsonResponse({ success: true, message: 'No recipients found to send.' }, 200);
  }

  const apiUrl = `https://graph.facebook.com/v19.0/${phoneId}/messages`;
  const results: SendResult[] = [];
  let successCount = 0;
  let errorCount = 0;

  for (const phone of recipients) {
    const formattedPhone = formatPhone(phone);
    const messageBody = {
      messaging_product: 'whatsapp',
      to: formattedPhone,
      type: 'template',
      template: {
        name: payload.messageTemplate,
        language: {
          code: payload.templateLanguage,
        },
        components: payload.variables
          ? [
            {
              type: 'body',
              parameters: payload.variables.map((value) => ({ type: 'text', text: value })),
            },
          ]
          : [],
      },
    };

    try {
      const apiResp = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messageBody),
      });

      if (apiResp.ok) {
        successCount++;
        results.push({ phone: formattedPhone, status: 'sent' });
      } else {
        errorCount++;
        results.push({ phone: formattedPhone, status: 'failed', error: await apiResp.json() });
      }
    } catch (error: unknown) {
      errorCount++;
      results.push({
        phone: formattedPhone,
        status: 'network_fail',
        error: error instanceof Error ? error.toString() : String(error),
      });
    }
  }

  return jsonResponse({
    success: true,
    summary: {
      total: recipients.length,
      successful: successCount,
      failed: errorCount,
    },
    details: results,
  }, 200);
}
