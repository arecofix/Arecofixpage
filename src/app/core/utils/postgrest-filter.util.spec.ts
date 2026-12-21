import {
  buildPostgrestContainsPattern,
  buildPostgrestOr,
  quotePostgrestValue,
} from './postgrest-filter.util';

describe('postgrest-filter.util', () => {
  it('quotes values and escapes quotes, backslashes and control characters', () => {
    expect(quotePostgrestValue('simple@example.com')).toBe('"simple@example.com"');
    expect(quotePostgrestValue('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(quotePostgrestValue('line\nbreak')).toBe('"linebreak"');
  });

  it('builds typed OR conditions with quoted values so commas and parentheses stay inside values', () => {
    const filter = buildPostgrestOr([
      { column: 'email', operator: 'ilike', value: 'a,b(1)@example.com' },
      { column: 'user_id', operator: 'eq', value: '11111111-2222-3333-4444-555555555555' },
    ]);

    expect(filter).toBe(
      'email.ilike."a,b(1)@example.com",user_id.eq."11111111-2222-3333-4444-555555555555"',
    );
  });

  it('rejects invalid column names', () => {
    expect(() =>
      buildPostgrestOr([{ column: 'email) or (1=1', operator: 'eq', value: 'x' }]),
    ).toThrow('Invalid PostgREST column name');
  });

  it('wraps search terms with PostgREST wildcards without raw interpolation', () => {
    expect(buildPostgrestContainsPattern('ana, perez')).toBe('*ana, perez*');
    expect(buildPostgrestContainsPattern('a"b')).toBe('*a"b*');
  });
});
