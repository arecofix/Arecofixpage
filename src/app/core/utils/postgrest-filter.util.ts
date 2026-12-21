/**
 * Helpers for building safe PostgREST filter expressions.
 *
 * Values interpolated into `.or(...)` / `.not(...)` are part of the PostgREST
 * filter grammar, so characters like `,`, `.`, `(`, `)`, `"` must not break out
 * of the value. PostgREST supports double-quoted values with backslash escapes;
 * these helpers centralize that quoting so callers never interpolate raw input.
 */

export type PostgrestComparisonOperator = 'eq' | 'ilike';

export interface PostgrestOrCondition {
  readonly column: string;
  readonly operator: PostgrestComparisonOperator;
  readonly value: string;
}

const SAFE_COLUMN_NAME = /^[a-z_][a-z0-9_]*$/i;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

/** Quotes a value for use inside a PostgREST filter expression. */
export function quotePostgrestValue(rawValue: string): string {
  const sanitized = rawValue.replace(CONTROL_CHARACTERS, '');
  const escaped = sanitized.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/** Builds the value part of a PostgREST `or=(...)` filter from typed conditions. */
export function buildPostgrestOr(conditions: readonly PostgrestOrCondition[]): string {
  return conditions
    .map(({ column, operator, value }) => {
      if (!SAFE_COLUMN_NAME.test(column)) {
        throw new Error(`Invalid PostgREST column name: ${column}`);
      }
      return `${column}.${operator}.${quotePostgrestValue(value)}`;
    })
    .join(',');
}

/**
 * Builds a contains-style pattern for `ilike` filters. PostgREST maps `*` to
 * SQL `%`, so callers do not need to URL-encode `%` themselves.
 */
export function buildPostgrestContainsPattern(term: string): string {
  const sanitized = term.replace(CONTROL_CHARACTERS, '');
  return `*${sanitized}*`;
}
