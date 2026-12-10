const AUTH_ERROR_MAP: Record<string, string> = {
  'invalid login credentials': 'Email o contraseña incorrectos.',
  'email not confirmed': 'Por favor confirma tu email antes de iniciar sesión.',
  'user not found': 'No existe una cuenta con este email.',
  'user already registered': 'Este email ya está registrado.',
  'email already exists': 'Este email ya está registrado.',
  'database error saving new user': 'Este email ya está registrado. Intentá iniciar sesión.',
  'duplicate key value violates unique constraint':
    'Este email ya está registrado. Intentá iniciar sesión.',
  unexpected_failure: 'Este email ya está registrado. Intentá iniciar sesión.',
  'weak password': 'La contraseña debe tener al menos 6 caracteres.',
  'invalid email': 'Por favor ingresa un email válido.',
  'token has expired or is invalid': 'El código es inválido o ha expirado.',
};

export function parseAuthError(
  error: unknown,
  fallbackMessage: string = 'Error al procesar la solicitud.'
): string {
  const errorMsg =
    typeof error === 'object' && error !== null && 'message' in error
      ? (error as { message?: unknown }).message
      : error;

  if (typeof errorMsg !== 'string' || !errorMsg) {
    return fallbackMessage;
  }

  const normalized = errorMsg.toLowerCase();
  for (const [key, value] of Object.entries(AUTH_ERROR_MAP)) {
    if (normalized.includes(key)) {
      return value;
    }
  }

  return errorMsg;
}
