import { isValidIconClass, normalizeIconClass } from './icon.utils';

describe('icon.utils', () => {
  it('normalizes FontAwesome style-prefixed values into a single icon class', () => {
    expect(normalizeIconClass('fas fa-tools')).toBe('fa-tools');
    expect(normalizeIconClass('  fa-solid fa-gamepad  ')).toBe('fa-gamepad');
  });

  it('returns the fallback for empty, style-only or malformed values', () => {
    expect(normalizeIconClass(null)).toBe('fa-tools');
    expect(normalizeIconClass('')).toBe('fa-tools');
    expect(normalizeIconClass('fa-solid')).toBe('fa-tools');
    expect(normalizeIconClass('fa-')).toBe('fa-tools');
    expect(normalizeIconClass('fa-tools', 'fa-check-circle')).toBe('fa-tools');
    expect(normalizeIconClass('not-an-icon', 'fa-check-circle')).toBe('fa-check-circle');
  });

  it('validates admin-entered icon classes while allowing empty values', () => {
    expect(isValidIconClass('')).toBe(true);
    expect(isValidIconClass(null)).toBe(true);
    expect(isValidIconClass('fa-tools')).toBe(true);
    expect(isValidIconClass('fas fa-tv')).toBe(true);
    expect(isValidIconClass('fa-solid')).toBe(false);
    expect(isValidIconClass('fa-')).toBe(false);
    expect(isValidIconClass('invalid')).toBe(false);
  });
});
