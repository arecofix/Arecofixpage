// Handler de envío directo (un único destinatario).
import type { DirectMessagePayload } from '../types.ts';
import { formatPhone, jsonResponse } from '../utils.ts';

export async function handleDirectMessage(
  payload: DirectMessagePayload,
  phoneId: string,
  accessToken: string,
): Promise<Response> {
  if (payload.type === 'template' && !payload.template) {
    throw new Error('Missing template payload for type "template".');
  }
  if (payload.type === 'text' && !payload.text) {
    throw new Error('Missing text payload for type "text".');
  }
  if (payload.type !== 'template' && payload.type !== 'text') {
    throw new Error('Invalid message type. Expected "template" or "text".');
  }

  const apiUrl = `https://graph.facebook.com/v19.0/${phoneId}/messages`;
  const messageBody = {
    messaging_product: 'whatsapp',
    to: formatPhone(payload.to),
    type: payload.type,
    ...(payload.type === 'template' ? { template: payload.template } : {}),
    ...(payload.type === 'text' ? { text: payload.text } : {}),
  };

  const apiResp = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messageBody),
  });

  const respData: unknown = await apiResp.json();

  if (apiResp.ok) {
    return jsonResponse({ success: true, data: respData }, 200);
  }
  return jsonResponse({ success: false, error: respData }, 400);
}
