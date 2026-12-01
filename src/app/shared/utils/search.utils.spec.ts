import { SearchUtils } from './search.utils';

describe('SearchUtils', () => {
  it('should sanitize PostgREST special characters', () => {
    expect(SearchUtils.sanitizePostgrestTerm('Juan, (Perez) *100%')).toBe('Juan Perez 100');
  });

  it('should normalize accents and case', () => {
    expect(SearchUtils.normalize('  Módulo Táctil  ')).toBe('modulo tactil');
  });
});
