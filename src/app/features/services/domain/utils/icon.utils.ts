const FONT_AWESOME_STYLE_CLASSES = new Set([
  'fa-solid',
  'fa-regular',
  'fa-brands',
  'fa-light',
  'fa-thin',
  'fa-duotone',
  'fa-sharp',
  'fas',
  'far',
  'fab',
  'fal',
  'fat',
  'fad',
]);

const FONT_AWESOME_ICON_PATTERN = /^fa-[a-z0-9-]+$/i;

/**
 * Returns a single valid FontAwesome icon class (e.g. `fa-tools`) or the fallback.
 * Accepts values such as `fas fa-tools` and strips the style prefix.
 */
export function normalizeIconClass(value: string | null | undefined, fallback = 'fa-tools'): string {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;

  for (const token of raw.split(/\s+/)) {
    const normalized = token.trim();
    const lower = normalized.toLowerCase();
    if (
      FONT_AWESOME_ICON_PATTERN.test(normalized) &&
      normalized.length > 3 &&
      !FONT_AWESOME_STYLE_CLASSES.has(lower)
    ) {
      return normalized;
    }
  }

  return fallback;
}

/**
 * Validates an admin-entered icon value. Empty values are allowed and fall back to `fa-tools`.
 */
export function isValidIconClass(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim();
  if (!raw) return true;
  return normalizeIconClass(raw, '') !== '';
}
