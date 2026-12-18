// Deno Edge Function: create-trial-tenant
// Migrada al patrón edge-runtime (Deno.serve nativo + import map),
// preservando la lógica y los contratos de respuesta originales.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

interface TurnstileVerifyResult {
  success: boolean;
  action?: string;
  hostname?: string;
  'error-codes'?: string[];
}

interface TrialRequestContext {
  headers: Headers;
  clientIp: string;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Genera una contraseña aleatoria (12 chars, mixta).
function generatePassword(length = 12): string {
  const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
  let retVal = '';
  for (let i = 0, n = charset.length; i < length; ++i) {
    retVal += charset.charAt(Math.floor(Math.random() * n));
  }
  return retVal;
}

function generateSlug(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '') +
    '-' + Math.floor(Math.random() * 1000);
}

/**
 * Verifica Turnstile (salvo bypass de test) y crea tenant + branch + usuario auth.
 */
export async function handleCreateTrialTenant(
  payload: Record<string, unknown>,
  supabaseAdmin: SupabaseClient,
  context: TrialRequestContext,
): Promise<Response> {
  const { headers, clientIp } = context;

  // --------------------------------------------------------------------------
  // Cloudflare Turnstile Verification (Anti-bot)
  // --------------------------------------------------------------------------
  // Test mode bypass: estrictamente condicionado con NODE_ENV como primer cortocircuito.
  const isTestBypass = Deno.env.get('NODE_ENV') === 'test' &&
    Boolean(Deno.env.get('TEST_SECRET')) &&
    headers.get('x-test-secret') === Deno.env.get('TEST_SECRET');

  if (!isTestBypass) {
    const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY');
    if (!turnstileSecret) {
      console.error('[Turnstile Config Error] TURNSTILE_SECRET_KEY no configurado.');
      return jsonResponse({ error: 'Configuración de seguridad incompleta en el servidor.' }, 503);
    }

    const turnstileToken = payload['cf-turnstile-response'] || payload['turnstileToken'] ||
      payload['turnstile_token'];

    if (!turnstileToken || typeof turnstileToken !== 'string' || turnstileToken.length > 2048) {
      return jsonResponse({ error: 'Verificación de captcha requerida.' }, 403);
    }

    let verifyRes: Response;
    try {
      verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: turnstileToken,
          remoteip: clientIp,
        }),
      });
    } catch (networkErr: unknown) {
      console.error('[Turnstile Network Error]', networkErr);
      return jsonResponse(
        { error: 'Servicio de verificación temporalmente no disponible.' },
        503,
      );
    }

    if (!verifyRes.ok) {
      console.error('[Turnstile 5xx Response]', verifyRes.status);
      return jsonResponse({ error: 'Servicio de verificación no disponible.' }, 503);
    }

    const verifyData = (await verifyRes.json()) as TurnstileVerifyResult;
    if (!verifyData.success) {
      console.warn('[Turnstile Token Invalid]', verifyData['error-codes']);
      return jsonResponse(
        { error: 'Verificación de captcha fallida o token inválido.' },
        403,
      );
    }

    if (verifyData.action && verifyData.action !== 'trial_signup') {
      console.warn('[Turnstile Action Mismatch]', verifyData.action);
      return jsonResponse({ error: 'Acción de captcha no autorizada.' }, 403);
    }

    const allowedHostnames = Deno.env.get('TURNSTILE_HOSTNAMES');
    if (allowedHostnames) {
      const hostnames = new Set(
        allowedHostnames.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
      );
      if (verifyData.hostname && !hostnames.has(verifyData.hostname.toLowerCase())) {
        console.warn('[Turnstile Hostname Mismatch]', verifyData.hostname, 'Allowed:', [...hostnames]);
        return jsonResponse({ error: 'Dominio de captcha no autorizado.' }, 403);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Input Validation (Format & required fields)
  // --------------------------------------------------------------------------
  const email = payload['email'];
  const businessName = payload['businessName'];
  const userName = payload['userName'];
  const subtitle = payload['subtitle'];
  const whatsapp = payload['whatsapp'];
  const currency = payload['currency'];
  const logoUrl = payload['logo_url'];

  if (!email || !businessName || !whatsapp) {
    return jsonResponse({ error: 'Faltan campos requeridos.' }, 400);
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanPhone = String(whatsapp).trim();
  const cleanBusinessName = String(businessName);
  const ownerName = typeof userName === 'string' && userName.trim().length > 0
    ? userName
    : `${cleanBusinessName} Admin`;

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(cleanEmail)) {
    return jsonResponse({ error: 'Formato de correo electrónico inválido.' }, 400);
  }

  const phoneRegex = /^\+?[0-9\s\-()]{6,20}$/;
  if (!phoneRegex.test(cleanPhone)) {
    return jsonResponse({ error: 'Formato de WhatsApp inválido.' }, 400);
  }

  // --------------------------------------------------------------------------
  // Sanitized Database Queries (parameterized .eq())
  // --------------------------------------------------------------------------
  const { data: emailProfiles, error: emailErr } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('email', cleanEmail)
    .limit(1);

  if (emailErr) throw emailErr;

  const { data: phoneProfiles, error: phoneErr } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('phone', cleanPhone)
    .limit(1);

  if (phoneErr) throw phoneErr;

  if ((emailProfiles && emailProfiles.length > 0) || (phoneProfiles && phoneProfiles.length > 0)) {
    return jsonResponse(
      { error: 'Ya existe una cuenta o prueba gratuita registrada con este correo o WhatsApp.' },
      400,
    );
  }

  // --------------------------------------------------------------------------
  // Expensive Operations (Tenant, Branch, Auth User provisioning)
  // --------------------------------------------------------------------------
  // 1) Crear Tenant (trial 72h)
  const tenantSlug = generateSlug(cleanBusinessName);
  const trialExpiresAt = new Date();
  trialExpiresAt.setHours(trialExpiresAt.getHours() + 72);

  const { data: tenant, error: tenantErr } = await supabaseAdmin
    .from('tenants')
    .insert({
      name: cleanBusinessName,
      slug: tenantSlug,
      plan_type: 'basic',
      is_active: true,
      currency: typeof currency === 'string' && currency.length > 0 ? currency : 'ARS',
      tax_percentage: 21,
      contact_email: cleanEmail,
      contact_phone: cleanPhone,
      branding_settings: {
        logo_url: typeof logoUrl === 'string' ? logoUrl : null,
        company_name: cleanBusinessName,
        whatsapp: cleanPhone,
        subtitle,
      },
    })
    .select()
    .single();

  if (tenantErr) {
    console.error('Tenant insertion error:', tenantErr);
    throw tenantErr;
  }
  if (!tenant) {
    throw new Error('No se pudo crear el tenant.');
  }
  const tenantId: string = tenant.id;

  // 2) Crear Branch
  const branchSlug = generateSlug(cleanBusinessName);
  const { data: branch, error: branchErr } = await supabaseAdmin
    .from('branches')
    .insert({
      tenant_id: tenantId,
      name: cleanBusinessName,
      slug: branchSlug,
      is_active: true,
      address: 'Dirección por definir',
      contact_phone: cleanPhone,
    })
    .select()
    .single();

  if (branchErr) {
    // Rollback tenant
    await supabaseAdmin.from('tenants').delete().eq('id', tenantId);
    throw branchErr;
  }
  if (!branch) {
    await supabaseAdmin.from('tenants').delete().eq('id', tenantId);
    throw new Error('No se pudo crear la sucursal.');
  }
  const branchId: string = branch.id;

  // 3) Crear usuario Auth con flag must_change_password
  const generatedPassword = generatePassword();
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: cleanEmail,
    password: generatedPassword,
    email_confirm: true,
    user_metadata: {
      tenant_id: tenantId,
      branch_id: branchId,
      role: 'tenant_owner',
      full_name: ownerName,
      must_change_password: true,
    },
  });

  if (authErr) {
    // Rollback branch & tenant
    await supabaseAdmin.from('branches').delete().eq('id', branchId);
    await supabaseAdmin.from('tenants').delete().eq('id', tenantId);
    throw authErr;
  }

  const userId = authUser.user?.id;
  if (!userId) {
    await supabaseAdmin.from('branches').delete().eq('id', branchId);
    await supabaseAdmin.from('tenants').delete().eq('id', tenantId);
    throw new Error('No se pudo crear el usuario de autenticación.');
  }

  // Vincular el owner al tenant
  await supabaseAdmin.from('tenants').update({ owner_id: userId }).eq('id', tenantId);

  // 4) Crear/Upsert Profile
  const { error: updateProfileErr } = await supabaseAdmin
    .from('profiles')
    .upsert({
      id: userId,
      tenant_id: tenantId,
      branch_id: branchId,
      role: 'tenant_owner',
      email: cleanEmail,
      full_name: ownerName,
      phone: cleanPhone,
      is_active: true,
      must_change_password: true,
    });

  if (updateProfileErr) {
    console.warn('Could not upsert profile (might be created by trigger):', updateProfileErr);
  }

  // 5) Crear notificación admin
  const notificationPayload = {
    tenant_id: null,
    user_id: null,
    scope: 'admin',
    type: 'info',
    title: '🆕 Nueva Prueba Gratuita Registrada',
    message: `${ownerName} (${cleanBusinessName}) se registró con el email ${cleanEmail}. WhatsApp: ${cleanPhone}.`,
    is_read: false,
    payload: {
      route: '/admin/branches',
      tenant_id: tenantId,
      branch_id: branchId,
      business_name: cleanBusinessName,
      owner_name: ownerName,
      owner_email: cleanEmail,
      owner_whatsapp: cleanPhone,
      logo_url: typeof logoUrl === 'string' ? logoUrl : null,
    },
  };

  const { error: notifErr } = await supabaseAdmin
    .from('notifications')
    .insert(notificationPayload);

  if (notifErr) {
    console.warn('Could not create admin notification:', notifErr.message);
  }

  return jsonResponse({
    success: true,
    message: 'Prueba gratuita creada con éxito.',
    credentials: {
      email: cleanEmail,
      password: generatedPassword,
    },
    tenantId,
    branchId,
  }, 200);
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  try {
    // ------------------------------------------------------------------------
    // 1. IP Extraction & Fail-CLOSED (Anti-DoS)
    // ------------------------------------------------------------------------
    const clientIp = req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();

    if (!clientIp) {
      return jsonResponse({ error: 'Origen no identificable.' }, 403);
    }

    const supabaseAdmin = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    );

    // ------------------------------------------------------------------------
    // 2. Rate Limiting Check (in DB via atomic RPC)
    // ------------------------------------------------------------------------
    const rateLimitPerHour = Number(Deno.env.get('RATE_LIMIT_PER_HOUR') || '5');

    // Hash SHA-256 de la IP por privacidad.
    const encoder = new TextEncoder();
    const ipData = encoder.encode(clientIp);
    const hashBuffer = await crypto.subtle.digest('SHA-256', ipData);
    const ipHash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const { data: isAllowed, error: rateLimitErr } = await supabaseAdmin.rpc(
      'check_trial_rate_limit',
      {
        p_ip_hash: ipHash,
        p_limit: rateLimitPerHour,
        p_window_seconds: 3600,
      },
    );

    // Fail-CLOSED ante error del RPC.
    if (rateLimitErr) {
      console.error('[RateLimit RPC Error]', rateLimitErr);
      return jsonResponse({ error: 'Servicio temporalmente no disponible.' }, 503);
    }

    if (isAllowed === false) {
      return jsonResponse(
        { error: 'Límite de solicitudes de prueba gratuita excedido. Por favor intente más tarde.' },
        429,
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    return await handleCreateTrialTenant(body, supabaseAdmin, {
      headers: req.headers,
      clientIp,
    });
  } catch (error: unknown) {
    console.error('Error creating trial:', error);
    const message = error instanceof Error ? error.message : 'Error interno del servidor.';
    return jsonResponse({ error: message }, 500);
  }
});
